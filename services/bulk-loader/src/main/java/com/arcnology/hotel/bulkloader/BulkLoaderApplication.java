package com.arcnology.hotel.bulkloader;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * Rung 7 — Salesforce Bulk API 2.0 ingest service.
 *
 * Why this exists as a SEPARATE Java service (not the React uiBundle / Data SDK):
 *  - The Data SDK is GraphQL/UI-API-scoped and excludes Bulk API 2.0.
 *  - Bulk ingest is an async, at-scale, server-to-server job — it needs persistent
 *    compute and a service identity (JWT bearer), not a user's browser session.
 *  - It can't run on Vercel (no Java runtime); it deploys to Railway/Render.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class BulkLoaderApplication {
    public static void main(String[] args) {
        SpringApplication.run(BulkLoaderApplication.class, args);
    }
}
