package com.arcnology.hotel.bulkloader.auth;

import com.arcnology.hotel.bulkloader.config.SalesforceProperties;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

/**
 * JWT bearer authentication to Salesforce (server-to-server, no interactive login).
 *
 * Assertion = base64url(header) + "." + base64url(payload) + "." + base64url(RS256 sig)
 *   header  : {"alg":"RS256"}
 *   payload : {"iss":clientId, "sub":username, "aud":loginUrl, "exp":now+300}
 * POST it to /services/oauth2/token with grant_type=jwt-bearer → access_token + instance_url.
 *
 * Token is cached until shortly before expiry (Salesforce sessions ~2h); we refresh
 * with a 5-minute safety buffer. This is the exact flow proven via the CLI de-risk.
 */
@Service
public class SalesforceAuthService {

    private final SalesforceProperties props;
    private final RestClient http = RestClient.create();
    private final Base64.Encoder b64url = Base64.getUrlEncoder().withoutPadding();

    private volatile SfConnection cached;
    private volatile Instant refreshAfter = Instant.EPOCH;

    public SalesforceAuthService(SalesforceProperties props) {
        this.props = props;
    }

    /** A live connection (token + instance url), refreshed on demand. */
    public synchronized SfConnection connection() {
        if (cached == null || Instant.now().isAfter(refreshAfter)) {
            cached = authenticate();
            // Refresh 5 minutes before the assumed ~2h session lifetime.
            refreshAfter = Instant.now().plusSeconds(115 * 60);
        }
        return cached;
    }

    private SfConnection authenticate() {
        String assertion = buildAssertion();
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer");
        form.add("assertion", assertion);

        @SuppressWarnings("unchecked")
        Map<String, Object> body = http.post()
                .uri(props.loginUrl() + "/services/oauth2/token")
                .header("Content-Type", "application/x-www-form-urlencoded")
                .body(form)
                .retrieve()
                .body(Map.class);

        if (body == null || body.get("access_token") == null) {
            throw new IllegalStateException("JWT token exchange failed: " + body);
        }
        return new SfConnection((String) body.get("access_token"), (String) body.get("instance_url"));
    }

    private String buildAssertion() {
        String header = b64url.encodeToString("{\"alg\":\"RS256\"}".getBytes(StandardCharsets.UTF_8));
        long exp = Instant.now().getEpochSecond() + 300;
        String claims = String.format(
                "{\"iss\":\"%s\",\"sub\":\"%s\",\"aud\":\"%s\",\"exp\":%d}",
                props.clientId(), props.username(), props.loginUrl(), exp);
        String payload = b64url.encodeToString(claims.getBytes(StandardCharsets.UTF_8));
        String signingInput = header + "." + payload;

        try {
            Signature rsa = Signature.getInstance("SHA256withRSA");
            rsa.initSign(loadPrivateKey());
            rsa.update(signingInput.getBytes(StandardCharsets.UTF_8));
            String signature = b64url.encodeToString(rsa.sign());
            return signingInput + "." + signature;
        } catch (Exception e) {
            throw new IllegalStateException("Failed to sign JWT assertion", e);
        }
    }

    private PrivateKey loadPrivateKey() throws Exception {
        String pem = props.normalizedPrivateKey()
                .replace("-----BEGIN PRIVATE KEY-----", "")
                .replace("-----END PRIVATE KEY-----", "")
                .replaceAll("\\s", "");
        byte[] der = Base64.getDecoder().decode(pem);
        return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(der));
    }

    /** Access token + the instance URL all data/bulk calls must target. */
    public record SfConnection(String accessToken, String instanceUrl) {}
}
