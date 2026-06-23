package com.arcnology.hotel.bulkloader.bulk;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * POST /ingest/{sobject}  body: raw CSV (text/csv)
 *   e.g. curl -X POST .../ingest/Property__c -H 'Content-Type: text/csv' --data-binary @props.csv
 * Returns the job outcome once it reaches a terminal state.
 */
@RestController
public class IngestController {

    private final BulkIngestService bulk;

    public IngestController(BulkIngestService bulk) {
        this.bulk = bulk;
    }

    @PostMapping(value = "/ingest/{sobject}", consumes = "text/csv")
    public JobResult ingest(
            @PathVariable String sobject,
            @RequestParam(defaultValue = "insert") String operation,
            @RequestBody String csv
    ) throws InterruptedException {
        return bulk.ingestCsv(sobject, operation, csv);
    }
}
