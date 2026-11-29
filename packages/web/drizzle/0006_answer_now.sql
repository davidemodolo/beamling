ALTER TABLE "messages" ADD COLUMN "answer_now_requested" boolean DEFAULT false NOT NULL;--> statement-breakpoint

-- What a running answer should do next: 'stop', 'answer' (end research now) or 'run'.
CREATE FUNCTION beamling_answer_signal(answer_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    (SELECT CASE WHEN stop_requested OR status <> 'streaming' THEN 'stop' WHEN answer_now_requested THEN 'answer' ELSE 'run' END
     FROM messages WHERE id = answer_id),
    'stop')
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION beamling_answer_signal(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION beamling_answer_signal(uuid) TO beamling_app;
