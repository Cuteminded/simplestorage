# SimpleStorage

SimpleStorage is a TypeScript query builder for IndexedDB. Its API follows the [Laravel query builder](https://laravel.com/docs/queries). It has no runtime dependencies.

## Install

`npm install @cuteminded/simplestorage`

SimpleStorage runs in browsers and web workers that support IndexedDB and `structuredClone`. In Node.js, provide an IndexedDB implementation before opening a database.

## Documentation

See the [GitHub wiki](https://github.com/Cuteminded/simplestorage/wiki) for examples, the query API, and schema upgrades.

## Development

With Node.js 22 or newer, run `npm ci` and `npm test`.
