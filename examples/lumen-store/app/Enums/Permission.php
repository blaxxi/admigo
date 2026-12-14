<?php

declare(strict_types=1);

namespace App\Enums;

enum Permission: string
{
    case ProductsView = 'products.view';
    case ProductsCreate = 'products.create';
    case ProductsUpdate = 'products.update';
    case ProductsDelete = 'products.delete';
    case ProductsBulk = 'products.bulk';
    case CustomersView = 'customers.view';
    case CustomersCreate = 'customers.create';
    case CustomersUpdate = 'customers.update';
    case CustomersDelete = 'customers.delete';
    case OrdersView = 'orders.view';
    case OrdersRefund = 'orders.refund';
    case TagsView = 'tags.view';
    case TagsManage = 'tags.manage';
    case OrdersUpdate = 'orders.update';
    case ProductsReindex = 'products.reindex';
    case JobsView = 'jobs.view';
    case ApiKeysManage = 'api-keys.manage';
    case UsersManage = 'users.manage';
}
