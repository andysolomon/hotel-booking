package com.arcnology.hotel.bulkloader.bulk;

import com.arcnology.hotel.bulkloader.auth.SalesforceAuthService;
import com.arcnology.hotel.bulkloader.auth.SalesforceAuthService.SfConnection;
import com.arcnology.hotel.bulkloader.config.SalesforceProperties;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.util.Map;
import java.util.Set;

/**
 * Bulk API 2.0 ingest — the exact lifecycle proven in scripts/demo/bulk-ingest.sh:
 *   1. POST  /jobs/ingest               create job (object, operation, CSV)
 *   2. PUT   /jobs/ingest/{id}/batches  upload CSV (Content-Type: text/csv)
 *   3. PATCH /jobs/ingest/{id}          {"state":"UploadComplete"}
 *   4. GET   /jobs/ingest/{id}          poll until JobComplete
 *
 * Async/at-scale ingest the Data SDK can't do — which is why this service exists.
 */
@Service
public class BulkIngestService {

    private static final Set<String> TERMINAL = Set.of("JobComplete", "Failed", "Aborted");

    private final SalesforceAuthService auth;
    private final SalesforceProperties props;
    private final RestClient http = RestClient.create();

    public BulkIngestService(SalesforceAuthService auth, SalesforceProperties props) {
        this.auth = auth;
        this.props = props;
    }

    public JobResult ingestCsv(String sobject, String operation, String csv) throws InterruptedException {
        SfConnection conn = auth.connection();
        String base = conn.instanceUrl() + "/services/data/" + props.apiVersion() + "/jobs/ingest";
        String bearer = "Bearer " + conn.accessToken();

        // 1. create job
        @SuppressWarnings("unchecked")
        Map<String, Object> created = http.post().uri(base)
                .header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("object", sobject, "operation", operation,
                        "contentType", "CSV", "lineEnding", "LF"))
                .retrieve().body(Map.class);
        String jobId = (String) created.get("id");

        // 2. upload CSV
        http.put().uri(base + "/" + jobId + "/batches")
                .header("Authorization", bearer)
                .contentType(new MediaType("text", "csv"))
                .body(csv)
                .retrieve().toBodilessEntity();

        // 3. mark UploadComplete
        http.patch().uri(base + "/" + jobId)
                .header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("state", "UploadComplete"))
                .retrieve().toBodilessEntity();

        // 4. poll until terminal (bounded — don't spin forever)
        Map<String, Object> status = null;
        for (int i = 0; i < 60; i++) {
            status = getJob(base, jobId, bearer);
            if (TERMINAL.contains(String.valueOf(status.get("state")))) {
                break;
            }
            Thread.sleep(2000);
        }

        return JobResult.from(jobId, status);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> getJob(String base, String jobId, String bearer) {
        return http.get().uri(base + "/" + jobId)
                .header("Authorization", bearer)
                .retrieve().body(Map.class);
    }
}
