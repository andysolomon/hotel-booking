package com.arcnology.hotel.bulkloader.bulk;

import java.util.Map;

/** Outcome of a Bulk API 2.0 ingest job, distilled from the job status. */
public record JobResult(
        String jobId,
        String state,
        int recordsProcessed,
        int recordsFailed
) {
    static JobResult from(String jobId, Map<String, Object> status) {
        if (status == null) {
            return new JobResult(jobId, "Unknown", 0, 0);
        }
        return new JobResult(
                jobId,
                String.valueOf(status.get("state")),
                asInt(status.get("numberRecordsProcessed")),
                asInt(status.get("numberRecordsFailed"))
        );
    }

    private static int asInt(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }
}
