<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Supplier extends Model
{
    use HasFactory;

    protected $fillable = [
        'name', 'phone', 'email', 'address',
        'opening_balance', 'outstanding_balance', 'status'
    ];

    public function purchases()
    {
        return $this->hasMany(Purchase::class);
    }
}
