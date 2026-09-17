<?php

/*
|--------------------------------------------------------------------------
| Architecture rules
|--------------------------------------------------------------------------
|
| Each rule exists because its absence produced a real defect, recorded in
| docs/AUDIT-2026-09-16.md. They are cheap to run and stop the codebase from
| decaying back to the state that audit found.
|
*/

// Under `config:cache`, env() returns null. That is how the add-money webhook
// secret check was silently disabled (audit C1 / H5).
arch('controllers do not call env() directly')
    ->expect('App\Http\Controllers')
    ->not->toUse(['env']);

arch('services do not call env() directly')
    ->expect('App\Services')
    ->not->toUse(['env']);

arch('middleware does not call env() directly')
    ->expect('App\Http\Middleware')
    ->not->toUse(['env']);

arch('no debugging helpers are committed')
    ->expect(['dd', 'dump', 'ray', 'var_dump', 'print_r'])
    ->not->toBeUsed();

arch('models live in the model namespace')
    ->expect('App\Models')
    ->toBeClasses()
    ->toExtend('Illuminate\Database\Eloquent\Model');

arch('middleware are classes')
    ->expect('App\Http\Middleware')
    ->toBeClasses();

arch('services are classes')
    ->expect('App\Services')
    ->toBeClasses();

// Domain logic must not depend on the HTTP layer.
arch('controllers are not used by services')
    ->expect('App\Http\Controllers')
    ->not->toBeUsedIn('App\Services');

arch('controllers are not used by models')
    ->expect('App\Http\Controllers')
    ->not->toBeUsedIn('App\Models');
