CREATE TABLE "dish_reminder" (
	"board_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"dish_id" uuid NOT NULL,
	"shown_on" date NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "dish_reminder_user_id_board_id_dish_id_pk" PRIMARY KEY("user_id","board_id","dish_id")
);
--> statement-breakpoint
ALTER TABLE "dish_reminder" ADD CONSTRAINT "dish_reminder_board_id_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_reminder" ADD CONSTRAINT "dish_reminder_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_reminder" ADD CONSTRAINT "dish_reminder_dish_id_dish_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dish"("id") ON DELETE cascade ON UPDATE no action;