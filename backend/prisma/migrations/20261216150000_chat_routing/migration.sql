-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "chat_job_id" TEXT,
ADD COLUMN     "chat_thread" TEXT;

-- CreateTable
CREATE TABLE "ChatClaim" (
    "job_id" TEXT NOT NULL,
    "thread" TEXT NOT NULL,
    "advisor_id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatClaim_pkey" PRIMARY KEY ("job_id","thread")
);

-- AddForeignKey
ALTER TABLE "ChatClaim" ADD CONSTRAINT "ChatClaim_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "repair_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatClaim" ADD CONSTRAINT "ChatClaim_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

