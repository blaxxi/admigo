<?php

declare(strict_types=1);

use App\Http\Controllers\Auth\SessionController;
use Illuminate\Support\Facades\Route;

Route::get('/', fn () => response()->json(['name' => config('app.name')]));

Route::post('login', [SessionController::class, 'store'])->name('login');
Route::post('logout', [SessionController::class, 'destroy'])->name('logout');
