<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('support_tickets', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('ticket', 40)->unique();
            $table->string('subject', 190);
            $table->string('priority', 20)->default('MEDIUM');
            $table->string('status', 20)->default('OPEN');
            $table->timestamp('last_reply_at')->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
            $table->index(['user_id', 'last_reply_at']);
        });

        Schema::create('support_ticket_replies', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('support_ticket_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('sender_type', 20)->default('USER');
            $table->text('message');
            $table->json('attachments')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['support_ticket_id', 'created_at']);
        });

        Schema::create('support_ticket_attachments', function (Blueprint $table): void {
            $table->id();
            $table->string('attachment_key', 80)->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('support_ticket_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('support_ticket_reply_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 255);
            $table->string('storage_path', 255);
            $table->string('content_type', 120)->nullable();
            $table->unsignedBigInteger('size')->nullable();
            $table->boolean('is_temporary')->default(true);
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'is_temporary']);
            $table->index(['support_ticket_id']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('support_ticket_attachments');
        Schema::dropIfExists('support_ticket_replies');
        Schema::dropIfExists('support_tickets');
    }
};
