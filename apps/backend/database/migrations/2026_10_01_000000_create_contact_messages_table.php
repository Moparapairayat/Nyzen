<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Messages sent from the website's contact form, kept so none is lost if the email that
        // announces it doesn't arrive.
        Schema::create('contact_messages', function (Blueprint $table): void {
            $table->id();
            $table->string('topic', 40);
            $table->string('name', 120)->nullable();
            $table->string('email', 190);
            $table->text('message');
            $table->string('ip', 45)->nullable();
            $table->timestamp('handled_at')->nullable();
            $table->timestamps();

            $table->index(['handled_at', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_messages');
    }
};
