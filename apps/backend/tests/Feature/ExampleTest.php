<?php

namespace Tests\Feature;

use Tests\TestCase;

class ExampleTest extends TestCase
{
    /**
     * The API has no pages; its root sends people to the website.
     */
    public function test_the_root_redirects_to_the_website(): void
    {
        config(['app.landing_url' => 'https://nyzen.one']);

        $this->get('/')->assertRedirect('https://nyzen.one');
    }
}
