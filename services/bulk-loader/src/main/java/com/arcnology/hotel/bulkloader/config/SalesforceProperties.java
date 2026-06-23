package com.arcnology.hotel.bulkloader.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Salesforce connection config — all from env (never committed).
 *
 *  clientId    = the External Client App / Connected App consumer key
 *  username    = the integration user the JWT impersonates (the JWT `sub`)
 *  loginUrl    = JWT audience + token endpoint host (https://login.salesforce.com,
 *                or the org's My Domain for scratch/sandbox)
 *  privateKey  = PKCS#8 PEM (see README for the openssl conversion); `\n` escapes
 *                are normalized so it can live on one env-var line
 *  apiVersion  = e.g. v66.0
 */
@ConfigurationProperties(prefix = "salesforce")
public record SalesforceProperties(
        String clientId,
        String username,
        String loginUrl,
        String privateKey,
        String apiVersion
) {
    public String normalizedPrivateKey() {
        return privateKey == null ? null : privateKey.replace("\\n", "\n");
    }
}
