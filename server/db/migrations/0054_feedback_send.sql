CREATE TABLE "feedback_send" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"ip_hash" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_send_one_sender" CHECK (("feedback_send"."user_id" is null) <> ("feedback_send"."ip_hash" is null))
);
--> statement-breakpoint
ALTER TABLE "feedback_send" ADD CONSTRAINT "feedback_send_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_send_sent_at_idx" ON "feedback_send" USING btree ("sent_at");