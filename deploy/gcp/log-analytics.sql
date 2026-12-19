-- Saved queries for Cloud Logging > Log Analytics (bucket beamling-eu, enabled by setup.sh).
-- Paste one query, run it, then Save, or Chart and add it to a dashboard. Logs keep 30 days.
-- Every query filters on timestamp, so the page's time range picker does not apply.
-- Answer rows are the one "answer" line per answer (lib/server/answer/outcome.ts): metadata only.

-- 1. Answers per day by mode and status, with average duration, searches and sources.
SELECT
  DATE(timestamp) AS day,
  JSON_VALUE(json_payload.mode) AS mode,
  JSON_VALUE(json_payload.status) AS status,
  COUNT(*) AS answers,
  ROUND(AVG(LAX_INT64(json_payload.durationMs)) / 1000, 1) AS avg_seconds,
  ROUND(AVG(LAX_INT64(json_payload.searchRequests)), 1) AS avg_searches,
  ROUND(AVG(LAX_INT64(json_payload.sources)), 1) AS avg_sources
FROM `beamling-prod.europe-west1.beamling-eu._AllLogs`
WHERE JSON_VALUE(json_payload.message) = 'answer'
  AND timestamp > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
GROUP BY day, mode, status
ORDER BY day DESC, answers DESC;

-- 2. Failed answers by error code and model, last 30 days.
SELECT
  JSON_VALUE(json_payload.errorCode) AS error_code,
  JSON_VALUE(json_payload.llmModel) AS model,
  JSON_VALUE(json_payload.searchProvider) AS search,
  COUNT(*) AS failures
FROM `beamling-prod.europe-west1.beamling-eu._AllLogs`
WHERE JSON_VALUE(json_payload.message) = 'answer'
  AND JSON_VALUE(json_payload.status) = 'error'
  AND timestamp > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
GROUP BY error_code, model, search
ORDER BY failures DESC;

-- 3. Server errors and warnings by message, last 30 days, with 5xx responses.
SELECT
  severity,
  COALESCE(JSON_VALUE(json_payload.message), CONCAT('HTTP ', CAST(http_request.status AS STRING))) AS event,
  COUNT(*) AS events,
  MAX(timestamp) AS last_seen
FROM `beamling-prod.europe-west1.beamling-eu._AllLogs`
WHERE severity IN ('ERROR', 'WARNING', 'CRITICAL')
  AND timestamp > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
GROUP BY severity, event
ORDER BY events DESC;

-- 4. Usage per week: active accounts, chats, questions per chat and answer length.
SELECT
  DATE_TRUNC(DATE(timestamp), WEEK(MONDAY)) AS week,
  COUNT(DISTINCT JSON_VALUE(json_payload.userId)) AS accounts,
  COUNT(DISTINCT JSON_VALUE(json_payload.conversationId)) AS chats,
  COUNT(*) AS answers,
  ROUND(COUNT(*) / NULLIF(COUNT(DISTINCT JSON_VALUE(json_payload.conversationId)), 0), 1) AS answers_per_chat,
  ROUND(AVG(LAX_INT64(json_payload.contentChars))) AS avg_answer_chars,
  SUM(IFNULL(LAX_INT64(json_payload.tokensIn), 0) + IFNULL(LAX_INT64(json_payload.tokensOut), 0)) AS tokens
FROM `beamling-prod.europe-west1.beamling-eu._AllLogs`
WHERE JSON_VALUE(json_payload.message) = 'answer'
  AND timestamp > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
GROUP BY week
ORDER BY week DESC;
