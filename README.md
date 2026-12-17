<div align="center">

# Vuejs Grid

**A lightweight data grid component for Vue 3: sorting, filtering, grouping, pagination and row selection.**

[npm](https://www.npmjs.com/package/gridvuejs) ·
[GitHub](https://github.com/maissour/grid-vuejs) ·
[Report a bug](https://github.com/maissour/grid-vuejs/issues) ·
[Request a feature](https://github.com/maissour/grid-vuejs/issues)

</div>

---

## Features

- **Sorting**: click a column title to sort. Several columns can be sorted at once.
- **Filtering**: text, date and drop-down filters in a filter row.
- **Grouping**: drag column headers into the group panel to build nested, collapsible groups.
- **Pagination**: a pager with an items-per-page selector.
- **Row selection**: click, <kbd>Ctrl</kbd>+click and <kbd>Shift</kbd>+click.
- **Column menu**: users can show and hide columns.
- **Custom cells**: scoped slots, components or render functions.
- **Controlled state** _(new in 0.3.0)_: bind sort, filters, groups, page, page size and selection with `v-model`.
- **Server-side data** _(new in 0.3.0)_: sort, filter and page on your server.
- **Export to Excel and PDF** _(new in 0.3.0)_: buttons that download every row as `.xlsx` or `.pdf`, with no
  extra dependencies.
- Written in TypeScript with the Composition API, and ships its type declarations.

## Installation

```sh
npm install gridvuejs
```

The grid draws its icons with [Font Awesome](https://fontawesome.com/) (installed with the grid). Import both
stylesheets once, for example in `main.ts`:

```ts
import "@fortawesome/fontawesome-free/css/all.min.css";
import "gridvuejs/style.css";
```

Requires Vue 3.5 or later.

## Quick start

```vue
<script setup lang="ts">
import { GridTable, type GridColumns } from "gridvuejs";

const columns: GridColumns[] = [
  { field: "name", title: "Name", filterable: true },
  {
    field: "department",
    title: "Department",
    filterable: true,
    filterCell: "dropDownlistFilter",
  },
  { field: "startDate", title: "Start date", format: "dd/mm/yyyy" },
  { field: "salary", title: "Salary" },
];

const employees = [
  {
    id: 1,
    name: "Amira Benali",
    department: "Engineering",
    startDate: "2021-03-14T09:00:00",
    salary: 82000,
  },
  {
    id: 2,
    name: "Lucas Martin",
    department: "Design",
    startDate: "2019-11-02T09:00:00",
    salary: 67500,
  },
  {
    id: 3,
    name: "Yuki Tanaka",
    department: "Sales",
    startDate: "2023-06-19T09:00:00",
    salary: 61000,
  },
];
</script>

<template>
  <GridTable
    :columns="columns"
    :data-items="employees"
    filterable
    groupable
    :custom-height="420"
  />
</template>
```

## Controlled state with `v-model` (new in 0.3.0)

Every part of the grid's state can be bound with `v-model`: start from a saved state, reset it, keep it in the
URL, or drive the grid from your own controls. Bindings you leave out keep working as internal state, so existing
code doesn't change.

```vue
<script setup lang="ts">
import { ref } from "vue";
import {
  GridTable,
  type FilterState,
  type GroupState,
  type RowKey,
  type SortState,
} from "gridvuejs";

// columns and employees as in the quick start

const sort = ref<SortState[]>([{ field: "name", direction: "asc" }]);
const filters = ref<FilterState[]>([]);
const groups = ref<GroupState[]>([]);
const page = ref(1);
const pageSize = ref(25);
const selection = ref<RowKey[]>([]);
</script>

<template>
  <GridTable
    v-model:sort="sort"
    v-model:filters="filters"
    v-model:groups="groups"
    v-model:page="page"
    v-model:page-size="pageSize"
    v-model:selection="selection"
    :columns="columns"
    :data-items="employees"
    :page-sizes="[10, 25, 50]"
    filterable
    groupable
  />
</template>
```

| Binding             | Type            | Default                  | Description                                                                                                                   |
| ------------------- | --------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `v-model:sort`      | `SortState[]`   | `[]`                     | Sorted columns, highest priority first: `{ field, direction }` with `direction` `'asc'` or `'desc'`.                          |
| `v-model:filters`   | `FilterState[]` | `[]`                     | Active filters: `{ field, value }`. Rows match when the field contains `value`, ignoring case. Used when `filterable` is set. |
| `v-model:groups`    | `GroupState[]`  | `[]`                     | Grouped columns, outermost first: `{ field, title }`. Used when `groupable` is set.                                           |
| `v-model:page`      | `number`        | `1`                      | Current page, starting at 1.                                                                                                  |
| `v-model:page-size` | `number`        | first `page-sizes` value | Rows per page. A size missing from `page-sizes` is added to the selector.                                                     |
| `v-model:selection` | `RowKey[]`      | `[]`                     | `row-id` values of the selected rows (strings or numbers, same type as in your data).                                         |

Good to know:

- The grid always replaces these arrays and never changes them in place, so a plain `watch(sort, ...)` sees
  every change.
- Changing a filter from the grid returns to page 1.
- A one-way binding such as `:page="2"` or `:sort="defaultSort"` only sets the starting state: the grid keeps
  its own state until the value you pass changes. Pass a constant or a ref, not an inline array (a new array
  on every render resets the grid).

### Recipes

Reset the grid:

```ts
sort.value = [];
filters.value = [];
groups.value = [];
page.value = 1;
selection.value = [];
```

Remember the sort between visits:

```ts
const sort = ref<SortState[]>(
  JSON.parse(localStorage.getItem("grid-sort") ?? "[]"),
);
watch(sort, (value) =>
  localStorage.setItem("grid-sort", JSON.stringify(value)),
);
```

## Server-side data

To page on your server, pass only the current page in `data-items` and the total number of rows in `total`.
The grid then shows `data-items` as they are, builds the pager from `total`, and updates `page` and
`page-size` when users move between pages. Set `:is-client-sort="false"` and `:is-client-filter="false"` to
sort and filter on the server too.

```vue
<script setup lang="ts">
import { ref, watch } from "vue";
import { GridTable, type FilterState, type SortState } from "gridvuejs";

// columns as in the quick start

const page = ref(1);
const pageSize = ref(20);
const sort = ref<SortState[]>([]);
const filters = ref<FilterState[]>([]);
const rows = ref<Record<string, any>[]>([]);
const total = ref(0);

watch(
  [page, pageSize, sort, filters],
  async () => {
    const query = new URLSearchParams({
      page: String(page.value),
      pageSize: String(pageSize.value),
      sort: JSON.stringify(sort.value),
      filters: JSON.stringify(filters.value),
    });
    const response = await fetch(`/api/employees?${query}`);
    const body = await response.json(); // { rows: [...], total: 1234 }
    rows.value = body.rows;
    total.value = body.total;
  },
  { immediate: true },
);
</script>

<template>
  <GridTable
    v-model:page="page"
    v-model:page-size="pageSize"
    v-model:sort="sort"
    v-model:filters="filters"
    :columns="columns"
    :data-items="rows"
    :total="total"
    :is-client-sort="false"
    :is-client-filter="false"
    filterable
  />
</template>
```

With `total` set, grouping applies to the rows of the current page.

## Export to Excel and PDF (new in 0.3.0)

Turn on `excel-export`, `pdf-export` or both. Each one adds a button above the grid; clicking it downloads the
data as a file:

```vue
<GridTable
  :columns="columns"
  :data-items="employees"
  excel-export
  pdf-export
  export-file-name="employees"
/>
```

What gets exported:

- **Every row, on every page**, with the user's current filters and sort (and in group order when rows are
  grouped). Not just the page on screen.
- **The visible columns**, in order, with their titles. Columns hidden from the column menu are left out.
- **Values, not cell templates**: dates use the column's `format`; custom cells (slots and `cell` renderers) are
  not used.

The **Excel** file keeps real values: numbers stay numbers, dates are Excel dates shown in the column's format,
and `true`/`false` stay booleans. The header row is bold, frozen while scrolling and has filter buttons.

The **PDF** file is an A4 table in the grid's colors, with the header repeated on every page and page numbers.
It switches to landscape when the columns don't fit, and shortens text that is too long with "…". It uses the
standard Helvetica font, which covers Latin characters (including accents such as é, ç and ü); other scripts
(Arabic, Chinese, emoji…) print as "?", so use the Excel export for that data.

The export code is loaded the first time a button is clicked, so it costs nothing until then.

**Server-side data**: with `total` set, the grid only has the current page. Give it `export-data`, a function
that returns every row (or a promise of them), and the export uses those rows:

```vue
<script setup lang="ts">
// columns, rows, total and filters as in the server-side example above

const fetchAllRows = async () => {
  const query = new URLSearchParams({
    all: "true",
    filters: JSON.stringify(filters.value),
  });
  const response = await fetch(`/api/employees?${query}`);
  return response.json();
};
</script>

<template>
  <GridTable
    :columns="columns"
    :data-items="rows"
    :total="total"
    excel-export
    :export-data="fetchAllRows"
  />
</template>
```

**Your own buttons**: the grid also exposes `exportToExcel()` and `exportToPdf()`, so you can export without its
toolbar:

```vue
<script setup lang="ts">
import { ref } from "vue";
import { GridTable } from "gridvuejs";

// columns and employees as in the quick start

const grid = ref<InstanceType<typeof GridTable> | null>(null);
</script>

<template>
  <button type="button" @click="grid?.exportToExcel()">Download</button>
  <GridTable ref="grid" :columns="columns" :data-items="employees" />
</template>
```

## Props

| Prop               | Type                                  | Default             | Description                                                                                                |
| ------------------ | ------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `columns`          | `GridColumns[]`                       | `[]`                | Column definitions (see [Columns](#columns)). Read once, when the grid mounts.                             |
| `data-items`       | `object[]`                            | `[]`                | The rows. With `total` set, only the current page.                                                         |
| `row-id`           | `string`                              | `'id'`              | Field that identifies a row. Used by selection.                                                            |
| `custom-height`    | `number`                              | `0`                 | Height of the scrolling table in pixels (16 px are subtracted for spacing). `0` fills the parent's height. |
| `filterable`       | `boolean`                             | `false`             | Shows the filter row, with a filter for each column that has `filterable: true`.                           |
| `groupable`        | `boolean`                             | `false`             | Shows the group panel.                                                                                     |
| `is-client-sort`   | `boolean`                             | `true`              | `false` leaves sorting to you: the grid only updates `sort` and emits `sort-change`.                       |
| `is-client-filter` | `boolean`                             | `true`              | `false` leaves filtering to you: the grid only updates `filters` and emits `filter-change`.                |
| `page-sizes`       | `number[]`                            | `[10, 20, 50, 100]` | Choices in the items-per-page selector. _New in 0.3.0._                                                    |
| `total`            | `number`                              | not set             | Total rows on the server. When set, `data-items` is the current page. _New in 0.3.0._                      |
| `excel-export`     | `boolean`                             | `false`             | Shows an "Excel" button that downloads every row as an `.xlsx` file. _New in 0.3.0._                       |
| `pdf-export`       | `boolean`                             | `false`             | Shows a "PDF" button that downloads every row as a `.pdf` file. _New in 0.3.0._                            |
| `export-file-name` | `string`                              | `'export'`          | Name of the exported file, without its extension. _New in 0.3.0._                                          |
| `export-data`      | `() => object[] \| Promise<object[]>` | not set             | Rows to export instead of the grid's own, e.g. every row from your server. _New in 0.3.0._                 |

## Events

| Event           | Payload                                                    | Emitted when                                                     |
| --------------- | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| `sort-change`   | `SortState[]`                                              | A column title is clicked.                                       |
| `filter-change` | `FilterState[]`                                            | A filter changes.                                                |
| `group-change`  | `GroupState[]`                                             | A column is dropped on the group panel, or a group is removed.   |
| `page-change`   | `{ pageState: { skip, take }, pageNumber }`                | The page or the page size changes. `take` is `skip` + page size. |
| `selected-rows` | `object[]`                                                 | A row is clicked. Carries the selected row objects.              |
| `update:*`      | see [`v-model`](#controlled-state-with-v-model-new-in-030) | One for each `v-model` binding.                                  |

Selection: a click selects one row, <kbd>Ctrl</kbd>+click adds or removes a row, and <kbd>Shift</kbd>+click
selects the rows between the selected row and the clicked one, in the order they are shown.

## Slots

`#cell-<field>` customizes one column's cells. It receives `{ row, value, column }`:

```vue
<GridTable :columns="columns" :data-items="employees">
  <template #cell-salary="{ value }">
    {{ value.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) }}
  </template>
</GridTable>
```

## Columns

| Option       | Type                                                       | Description                                                                                                |
| ------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `field`      | `string`                                                   | Key read from each row.                                                                                    |
| `title`      | `string`                                                   | Header text.                                                                                               |
| `hidden`     | `boolean`                                                  | Starts hidden. Users can show it from the column menu (⋮).                                                 |
| `filterable` | `boolean`                                                  | Adds a filter for this column when the grid has `filterable`.                                              |
| `filterCell` | `'textFilter'` \| `'dateFilter'` \| `'dropDownlistFilter'` | Filter type. Default: `'textFilter'`.                                                                      |
| `format`     | `string`                                                   | Date format for `Date` values and ISO date strings, with `dd`, `mm`, `yyyy` and `yy`, e.g. `'dd/mm/yyyy'`. |
| `cell`       | component or render function                               | Custom cell. A component receives `dataItem`, `field` and `value`; wrap it in `markRaw()`.                 |

## Styling

`gridvuejs/style.css` styles the grid with plain CSS classes such as `.t-header`, `.t-sticky` (the table),
`.selectedRow`, `.t-footer-container` (the pager) and `.t-toolbar` / `.t-export-button` (the export buttons).
Override them in your own stylesheet, loaded after the grid's.

## TypeScript

Types are included. Besides `GridTable`, the package exports `GridColumns`, `SortState`, `FilterState`,
`GroupState`, `PageState`, `PageChangeEvent`, `RowKey`, `GridCellProps` and the `SortDirection` enum.

## Changelog

### 0.3.0

- New: `v-model:sort`, `v-model:filters`, `v-model:groups`, `v-model:page`, `v-model:page-size` and
  `v-model:selection`.
- New: `page-sizes` and `total` props (server-side paging).
- New: export to Excel and PDF, with the `excel-export`, `pdf-export`, `export-file-name` and `export-data`
  props and the `exportToExcel()` and `exportToPdf()` methods.
- New: changing a filter returns to page 1.
- Fixed: while a filter was active, the pager and the "total rows" count only covered the current page.
- Fixed: choosing "All" in a drop-down filter that had no value hid every row.
- Fixed: turning `groupable` off while columns were grouped threw an error.
- Fixed: removing a group from the group panel didn't emit `group-change`.
- Fixed: <kbd>Shift</kbd>+click selected rows in data order instead of the order on screen.
- Fixed: the next and last page buttons could stay disabled after reaching the last page.
- Fixed: `import 'gridvuejs/style.css'` pointed to a missing file, and type declarations were not published.

## Development

```sh
npm install
npm run build        # type-checks and builds dist/ (JavaScript, CSS and type declarations)
npm run type-check
npm run format
```

## License

[MIT](./LICENSE)
