<script setup lang="ts">
<<<<<<< HEAD
import '@/assets/style.css'
import { computed, ref, type PropType, onMounted, onBeforeUnmount, defineComponent, h } from 'vue'
=======
import { computed, ref, type PropType, onMounted, onBeforeUnmount, h, watch } from 'vue'
>>>>>>> master
import {
  SortDirection,
  type DisplayItem,
  type FilterState,
  type GridColumns,
  type GroupItem,
  type GroupState,
  type IdTextDto,
  type PageChangeEvent,
  type PageState,
  type RowItem,
  type RowKey,
  type SortState,
} from './index.types'
import { formatDateDynamic, ISO_DATE } from '.'
import type { ExportTable } from './export/table'
import dateFilterTemplate from './templates/dateFilterTemplate.vue'
import dropDownlistTemplate from './templates/dropDownlistTemplate.vue'
import textFilterTemplate from './templates/textFilterTemplate.vue'

// Emits
const emits = defineEmits<{
  selectedRows: [rows: Record<string, any>[]]
  sortChange: [sort: SortState[]]
  filterChange: [filters: FilterState[]]
  groupChange: [groups: GroupState[]]
  pageChange: [event: PageChangeEvent]
}>()

// Props
const props = defineProps({
  columns: {
    type: Array as PropType<GridColumns[]>,
    default: () => [],
  },
  dataItems: {
    type: Array as PropType<Record<string, any>[]>,
    default: () => [],
  },
  rowId: {
    type: String,
    default: 'id',
  },
  customHeight: {
    type: Number,
    default: 0,
  },
  filterable: {
    type: Boolean,
    default: false,
  },
  groupable: {
    type: Boolean,
    default: false,
  },
  isClientSort: {
    type: Boolean,
    default: true,
  },
  isClientFilter: {
    type: Boolean,
    default: true,
  },
  pageSizes: {
    type: Array as PropType<number[]>,
    default: () => [10, 20, 50, 100],
  },
  // Total number of rows on the server. When set, dataItems is treated as the current page only.
  total: {
    type: Number,
    required: false,
  },
  // Show an "Excel" button that downloads every row (all pages) as an .xlsx file
  excelExport: {
    type: Boolean,
    default: false,
  },
  // Show a "PDF" button that downloads every row (all pages) as a .pdf file
  pdfExport: {
    type: Boolean,
    default: false,
  },
  // Name of the exported file, without its extension
  exportFileName: {
    type: String,
    default: 'export',
  },
  // Rows to export instead of the grid's own: use it with server paging to fetch every row
  exportData: {
    type: Function as PropType<() => Record<string, any>[] | Promise<Record<string, any>[]>>,
    required: false,
  },
})

// Two-way bindings: v-model:sort, v-model:filters, v-model:groups, v-model:page,
// v-model:page-size and v-model:selection. A model the parent doesn't bind keeps working as
// internal state, so existing code behaves as before.
const sortState = defineModel<SortState[]>('sort', { default: () => [] })
const filterState = defineModel<FilterState[]>('filters', { default: () => [] })
const groupeState = defineModel<GroupState[]>('groups', { default: () => [] })
const selectedPage = defineModel<number>('page', { default: 1 })
const pageSizeModel = defineModel<number>('pageSize')
const selection = defineModel<RowKey[]>('selection', { default: () => [] })

// Data
const dateFilterTemplateSlot = 'dateFilter'
const dropdownListFilterTemplateSlot = 'dropDownlistFilter'
const textFilterTemplateSlot = 'textFilter'
const defaultSelection = 'All'
const gridMargin = 16
const maxVisiblePageNumber = 3
const localColumns = ref<GridColumns[]>([])
const isDragging = ref(false)
const isDragOver = ref(false)
const draggedColTitle = ref('')
const openMenuField = ref<string | null>(null)
const dragX = ref(0)
const dragY = ref(0)
const transparentImg = new Image()
const collapsedGroups = ref<Set<string>>(new Set())
const exporting = ref<'excel' | 'pdf' | null>(null)
// Selected rows, kept so selectedRows can still report them once they leave dataItems
// (for example after moving to another page with server paging).
const knownRows = new Map<RowKey, Record<string, any>>()
transparentImg.src =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

// Computed
const visibleColumns = computed(() => {
  const columns = localColumns.value
  return columns.filter((x) => !x.hidden)
})

const isServerPaging = computed(() => props.total != null)

const isGrouped = computed(() => props.groupable && groupeState.value.length > 0)

const currentPageSize = computed(() => pageSizeModel.value ?? props.pageSizes[0] ?? 10)

const pageSizeOptions = computed(() =>
  [...new Set([...props.pageSizes, currentPageSize.value])].sort((a, b) => a - b),
)

// Filtered and sorted rows, before paging
const processedRows = computed(() => {
  let data: Record<string, any>[] = props.dataItems

  // Filter
  if (filterState.value.length > 0 && props.filterable && props.isClientFilter) {
    data = data.filter((item) =>
      filterState.value.every((filter) => {
        const cellValue = item[filter.field]
        if (cellValue == null) return false
        return String(cellValue).toLowerCase().includes(filter.value.toLowerCase())
      }),
    )
  }

  // Sort
  if (sortState.value.length > 0 && props.isClientSort) {
    data = [...data].sort((a, b) => {
      for (const sort of sortState.value) {
        const comparison = compareValues(a[sort.field], b[sort.field])
        if (comparison !== 0) {
          return sort.direction === SortDirection.ascending ? comparison : -comparison
        }
      }
      return 0
    })
  }

  return data
})

// All rows in the order they are displayed, across pages (grouped rows come group by group)
const orderedRows = computed(() => {
  if (!isGrouped.value) return processedRows.value

  const fields = groupeState.value.map((g) => g.field)
  return groupData(processedRows.value, fields)
    .filter((i): i is RowItem => i.type === 'row')
    .map((i) => i.row)
})

const pageRows = computed(() => {
  // With server paging, dataItems already is the current page
  if (isServerPaging.value) return orderedRows.value

  const { skip, take } = pageStateFor(selectedPage.value, currentPageSize.value)
  return orderedRows.value.slice(skip, take)
})

const groupedItems = computed(() =>
  groupData(
    pageRows.value,
    groupeState.value.map((g) => g.field),
  ),
)

const totalRows = computed(() =>
  isServerPaging.value ? (props.total as number) : processedRows.value.length,
)

const pageCount = computed(() => Math.ceil(totalRows.value / currentPageSize.value))

const isFirstPage = computed(() => selectedPage.value <= 1)

const isLastPage = computed(() => selectedPage.value >= pageCount.value)

const visiblePages = computed(() => {
  let rangeArray = Array.from({ length: pageCount.value }, (_, i) => i + 1)
  let pages = []
  const start = Math.floor((selectedPage.value - 1) / maxVisiblePageNumber) * maxVisiblePageNumber
  const end = start + maxVisiblePageNumber
  pages = rangeArray.slice(start, end)
  return pages
})

const selectedKeys = computed(() => new Set(selection.value))

// Methods
const calcHeight = (): string => {
  if (props.customHeight !== 0) {
    return props.customHeight - gridMargin + 'px'
  }
  return '100%'
}

const capitalizeTitleCol = (colname: string): string => {
  if (!colname) return colname
  return colname.charAt(0).toUpperCase() + colname.slice(1)
}

const displayHiddenColumns = (col: GridColumns) => {
  openMenuField.value = openMenuField.value === col.field ? null : col.field
}

const onChangeHiddenColumns = (event: Event, col: GridColumns) => {
  const checked = (event.target as HTMLInputElement).checked
  const column = localColumns.value.find((c) => c.field === col.field)
  if (column) {
    column.hidden = !checked
  }
}

const closeMenu = () => (openMenuField.value = null)

const isGroupItem = (item: DisplayItem): item is GroupItem => item.type === 'group'

const computeTotalRows = (): string => totalRows.value + ' total rows'

const displayCell = (col: GridColumns, row: any): string => {
  const value = row[col.field]

  if (!col.format) return value ?? ''

  const isDateLike = value instanceof Date || (typeof value === 'string' && ISO_DATE.test(value))
  if (!isDateLike) return value ?? ''

  const date = new Date(value)
  if (isNaN(date.getTime())) return String(value)

  return formatDateDynamic(date, col.format)
}

const CellRenderer = (p: { col: GridColumns; row: any }) => {
  const { col, row } = p
  const cell = col.cell
  const props = { dataItem: row, field: col.field, value: row[col.field] }

  if (typeof cell === 'function') return cell(h, displayCell(col, row), props, {})
  return h(cell, props)
}

const FilterCellRenderer = (col: GridColumns) => {
  const cell = col.filterCell
  const props = { column: col }

  if (typeof cell === 'function') return cell(h, col, props, {})
  return h(cell, props)
}

const rowKey = (row: Record<string, any>): RowKey => row[props.rowId]

const selectedRowClass = (dataItem: Record<string, any>): string => {
  return selectedKeys.value.has(rowKey(dataItem)) ? 'selectedRow' : ''
}

const computeSelection = (): string => {
  if (selection.value.length == 1) {
    return '1 selected row'
  }

  if (selection.value.length > 1) {
    return selection.value.length + ' selected rows'
  }
  return ''
}

const rowsForKeys = (keys: RowKey[]): Record<string, any>[] => {
  const rowsByKey = new Map(props.dataItems.map((row) => [rowKey(row), row]))
  return keys
    .map((key) => rowsByKey.get(key) ?? knownRows.get(key))
    .filter((row): row is Record<string, any> => row !== undefined)
}

const getDirectionClass = (field: string): string => {
  const col = sortState.value.find((x) => x.field == field)
  if (col) {
    if (col.direction == SortDirection.ascending) {
      return 'fa-solid fa-chevron-up'
    } else if (col.direction == SortDirection.descending) {
      return 'fa-solid fa-chevron-down'
    }
  }
  return ''
}

const getCollapseClassIcon = (collapsed: boolean): string => {
  return collapsed ? 'fa-solid fa-chevron-right' : 'fa-solid fa-chevron-down'
}

const toggleCollapse = (groupKey: string) => {
  if (collapsedGroups.value.has(groupKey)) {
    collapsedGroups.value.delete(groupKey)
  } else {
    collapsedGroups.value.add(groupKey)
  }
  collapsedGroups.value = new Set(collapsedGroups.value)
}

const isGroupCollapsed = (groupKey: string): boolean => {
  return collapsedGroups.value.has(groupKey)
}

const getFilterValue = (field: string): string => {
  return filterState.value.find((f) => f.field === field)?.value ?? ''
}

const groupData = (
  data: Record<string, any>[],
  fields: string[],
  level = 0,
  ancestors: string[] = [],
): DisplayItem[] => {
  if (level >= fields.length) {
    return data.map((row) => ({ type: 'row', row, ancestors }))
  }

  const field = fields[level]

  const groups = new Map<any, Record<string, any>[]>()
  data.forEach((item) => {
    const value = item[field as string]
    if (!groups.has(value)) groups.set(value, [])
    groups.get(value)!.push(item)
  })

  const result: DisplayItem[] = []
  groups.forEach((items, value) => {
    const label = `${field} : ${value}`
    const parentKey = ancestors[ancestors.length - 1]
    const key = parentKey ? `${parentKey} | ${label}` : label

    result.push({ type: 'group', key, label, level, ancestors })
    result.push(...groupData(items, fields, level + 1, [...ancestors, key]))
  })

  return result
}

const baseProps = (col: GridColumns) => ({
  field: col.field,
  value: getFilterValue(col.field),
})

const getDateFilterProps = (col: GridColumns) => ({
  templateProps: {
    ...baseProps(col),
    format: col.format as string,
    onChange: (v: any) => setFilterValue(col.field, v),
  },
})

const dropdownListItems = (col: GridColumns): IdTextDto[] => {
  if (props.dataItems.length === 0) {
    return []
  }

  const uniqueValues = new Set(
    props.dataItems
      .map((item: any) => item[col.field])
      .filter((v: any) => v !== null && v !== undefined && v !== ''),
  )
  const all: IdTextDto = { id: 0, text: defaultSelection }
  let list = Array.from(uniqueValues)
    .sort()
    .map((value: any, idx: number) => ({
      id: idx + 1,
      text: String(value),
    }))
  list.unshift(all)
  return list
}

const getDropdownFilterProps = (col: GridColumns) => ({
  templateProps: {
    ...baseProps(col),
    onChange: (v: any) => setFilterValue(col.field, v),
    dataItemList: dropdownListItems(col),
  },
})

const getTextFilterProps = (col: GridColumns) => ({
  templateProps: {
    ...baseProps(col),
    onChange: (v: any) => setFilterValue(col.field, v),
  },
})

// Models are always replaced, never mutated in place: a bound v-model must emit an update to
// change the parent's value. Events carry the new value directly, because a bound model only
// reflects it after the parent re-renders.

const selectionChange = (event: MouseEvent, dataItem: Record<string, any>) => {
  const key = rowKey(dataItem)
  const current = selection.value
  const isSelected = selectedKeys.value.has(key)
  let next = current

  if (event.ctrlKey) {
    next = isSelected ? current.filter((k) => k !== key) : [...current, key]
  } else if (event.shiftKey) {
    if (current.length == 1 && !isSelected) {
      // Select every row between the selected row and this one, in the order they are shown
      const order = orderedRows.value
      const from = order.findIndex((row) => rowKey(row) === current[0])
      const to = order.findIndex((row) => rowKey(row) === key)
      const between =
        from == -1 || to == -1 ? [] : order.slice(Math.min(from, to) + 1, Math.max(from, to))
      between.forEach((row) => knownRows.set(rowKey(row), row))
      next = [...current, key, ...between.map(rowKey)]
    }
  } else if (!isSelected) {
    next = [key]
  }

  if (next !== current) {
    knownRows.set(key, dataItem)
    for (const known of knownRows.keys()) {
      if (!next.includes(known)) knownRows.delete(known)
    }
    selection.value = next
  }

  emits('selectedRows', rowsForKeys(next))
}

const sortList = (event: MouseEvent, field: string) => {
  const col = sortState.value.find((x) => x.field == field)
  let next: SortState[]
  if (!col) {
    next = [...sortState.value, { field, direction: SortDirection.ascending }]
  } else if (col.direction === SortDirection.ascending) {
    next = sortState.value.map((x) =>
      x.field == field ? { ...x, direction: SortDirection.descending } : x,
    )
  } else {
    next = sortState.value.filter((x) => x.field != field)
  }
  sortState.value = next
  emits('sortChange', next)
}

const setFilterValue = (field: string, value: string) => {
  const exists = filterState.value.some((f) => f.field === field)
  let next = filterState.value
  // Choosing "All" or clearing the input removes the filter
  if (value === '' || value === defaultSelection) {
    if (exists) next = filterState.value.filter((f) => f.field !== field)
  } else if (exists) {
    next = filterState.value.map((f) => (f.field === field ? { ...f, value } : f))
  } else {
    next = [...filterState.value, { field, value }]
  }

  if (next !== filterState.value) {
    filterState.value = next
  }
  emits('filterChange', next)

  // A new filter result starts on the first page
  if (selectedPage.value != 1) {
    selectPage(1)
  }
}

const onHeaderDragStart = (event: DragEvent, col: GridColumns) => {
  event.dataTransfer?.setData(
    'application/json',
    JSON.stringify({ field: col.field, title: col.title }),
  )
  event.dataTransfer!.effectAllowed = 'move'
  event.dataTransfer?.setDragImage(transparentImg, 0, 0)

  draggedColTitle.value = col.title
  dragX.value = event.clientX + 12
  dragY.value = event.clientY + 12
  document.addEventListener('dragover', onDocumentDragOver)
  isDragging.value = true
}

const onDocumentDragOver = (event: DragEvent) => {
  event.preventDefault()
  dragX.value = event.clientX + 12
  dragY.value = event.clientY + 12
}

const onHeaderDragEnd = () => {
  isDragging.value = false
  isDragOver.value = false
  document.removeEventListener('dragover', onDocumentDragOver)
}

const onGroupDragOver = () => {
  isDragOver.value = true
}

const onGroupDragLeave = () => {
  isDragOver.value = false
}

const onGroupDrop = (event: DragEvent) => {
  isDragOver.value = false
  isDragging.value = false
  const data = event.dataTransfer?.getData('application/json')
  if (!data) return

  const dropped: GroupState = JSON.parse(data)
  const alreadyGrouped = groupeState.value.some((g) => g.field === dropped.field)
  const next = alreadyGrouped ? groupeState.value : [...groupeState.value, dropped]
  if (!alreadyGrouped) {
    groupeState.value = next
  }
  emits('groupChange', next)
}

const removeGroup = (field: string) => {
  const next = groupeState.value.filter((g) => g.field !== field)
  groupeState.value = next
  emits('groupChange', next)
}

const pageStateFor = (pageNumber: number, size: number): PageState => ({
  skip: size * (pageNumber - 1),
  take: size * pageNumber,
})

const selectPage = (pageNumber: number, size = currentPageSize.value) => {
  selectedPage.value = pageNumber
  emits('pageChange', { pageState: pageStateFor(pageNumber, size), pageNumber })
}

const nextPage = () => {
  if (!isLastPage.value) selectPage(selectedPage.value + 1)
}

const previousPage = () => {
  if (!isFirstPage.value) selectPage(selectedPage.value - 1)
}

const lastPage = () => {
  if (!isLastPage.value) selectPage(pageCount.value)
}

const firstPage = () => {
  if (!isFirstPage.value) selectPage(1)
}

const onPageChange = (event: Event) => {
  const size = Number((event.target as HTMLSelectElement).value)
  pageSizeModel.value = size
  selectPage(1, size)
}

// Every row to export: all pages, with the user's filters, sort and grouping order. With server
// paging the grid only has the current page, so exportData (when given) supplies the rows.
const rowsToExport = async (): Promise<Record<string, any>[]> => {
  if (props.exportData) return await props.exportData()
  return isServerPaging.value ? props.dataItems : orderedRows.value
}

const runExport = async (format: 'excel' | 'pdf') => {
  if (exporting.value) return
  exporting.value = format
  try {
    const table: ExportTable = {
      fileName: props.exportFileName,
      columns: visibleColumns.value.map((col) => ({
        field: col.field,
        title: capitalizeTitleCol(col.title),
        format: col.format,
      })),
      rows: await rowsToExport(),
    }
    // Loaded on first use, so grids without export don't download this code
    if (format === 'excel') {
      const { exportToExcel } = await import('./export/excel')
      await exportToExcel(table)
    } else {
      const { exportToPdf } = await import('./export/pdf')
      await exportToPdf(table)
    }
  } finally {
    exporting.value = null
  }
}

// Lets parents export from their own buttons: gridRef.value.exportToExcel()
defineExpose({
  exportToExcel: () => runExport('excel'),
  exportToPdf: () => runExport('pdf'),
})

// Fewer pages than before (data or filters changed): move to the last page that still exists.
// With server paging the parent owns the page, so it is left alone.
watch(pageCount, (count) => {
  if (!isServerPaging.value && count > 0 && selectedPage.value > count) {
    selectPage(count)
  }
})

onMounted(() => {
  localColumns.value = (props.columns ?? []).map((c) => ({ ...c }))
  document.addEventListener('click', closeMenu)
})

onBeforeUnmount(() => document.removeEventListener('click', closeMenu))

// Helpers
// A function declaration (hoisted): the pageCount watcher can sort rows while setup still runs
function compareValues(aVal: any, bVal: any): number {
  if (aVal instanceof Date && bVal instanceof Date) {
    return aVal.getTime() - bVal.getTime()
  }

  if (typeof aVal === 'number' && typeof bVal === 'number') {
    return aVal - bVal
  }

  if (typeof aVal === 'string' && typeof bVal === 'string') {
    return aVal.localeCompare(bVal, undefined, { sensitivity: 'base' })
  }

  if (aVal < bVal) return -1
  if (aVal > bVal) return 1
  return 0
}

function cellValue(row: unknown, col: GridColumns) {
  return (row as Record<string, any>)[col.field]
}
</script>

<template>
  <div
    v-if="isDragging"
    class="t-drag-ghost"
    :class="{ 't-drag-ghost-over-zone': isDragOver }"
    :style="{ left: dragX + 'px', top: dragY + 'px' }"
  >
    <i :class="isDragOver ? 'fa-solid fa-circle-plus' : 'fa-regular fa-circle-xmark'"></i>
    <span>{{ draggedColTitle }}</span>
  </div>
  <div v-if="excelExport || pdfExport" class="t-toolbar">
    <button
      v-if="excelExport"
      type="button"
      class="t-export-button t-export-excel"
      :disabled="exporting !== null"
      @click="runExport('excel')"
    >
      <span
        :class="exporting === 'excel' ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-file-excel'"
        aria-hidden="true"
      ></span>
      Excel
    </button>
    <button
      v-if="pdfExport"
      type="button"
      class="t-export-button t-export-pdf"
      :disabled="exporting !== null"
      @click="runExport('pdf')"
    >
      <span
        :class="exporting === 'pdf' ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-file-pdf'"
        aria-hidden="true"
      ></span>
      PDF
    </button>
  </div>
  <div class="selectionRows">
    <span>{{ computeSelection() }}</span>
    <span>{{ computeTotalRows() }}</span>
  </div>
  <div
    class="t-group-container"
    v-if="groupable"
    :class="{ 't-group-container-drag-over': isDragOver }"
    @dragover.prevent="onGroupDragOver"
    @dragleave="onGroupDragLeave"
    @drop.prevent="onGroupDrop"
  >
    <div v-if="groupeState.length === 0" class="t-group-placeholder">
      Drag a column here to group
    </div>
    <span v-for="(group, idx) in groupeState" :key="idx" class="t-group-chip">
      {{ capitalizeTitleCol(group.title) }}
      <button class="t-group-chip-remove" @click="removeGroup(group.field)">×</button>
    </span>
  </div>
  <div class="t-sticky-wrap" :style="{ height: calcHeight(), minHeight: '120px' }">
    <table class="t-sticky">
      <thead>
        <tr>
          <th
            class="t-header"
            v-for="(col, idx) in visibleColumns"
            :key="idx"
            draggable="true"
            @dragstart="onHeaderDragStart($event, col)"
            @drag=""
            @dragend="onHeaderDragEnd"
          >
            <span class="t-title" @click="sortList($event, col.field)">
              {{ capitalizeTitleCol(col.title) }}
            </span>
            <span class="spaceInLeft" :class="getDirectionClass(col.field)"></span>
            <span
              class="fa-solid fa-ellipsis-vertical t-th-dots"
              @click.stop="displayHiddenColumns(col)"
            ></span>
            <div class="t-hidden-columns" v-if="openMenuField === col.field" @click.stop>
              <div class="t-hidden-columns-item" v-for="cols in localColumns">
                <span>
                  <input
                    type="checkbox"
                    name="hiddenColumns"
                    id="hiddenColumns"
                    :checked="!cols.hidden"
                    @change="onChangeHiddenColumns($event, cols)"
                  />
                </span>
                <span class="t-hidden-columns-item-title">{{ cols.title }}</span>
              </div>
            </div>
          </th>
        </tr>
        <tr class="t-filter-row" v-if="props.filterable">
          <th v-for="(col, idx) in localColumns" :key="idx">
            <template v-if="col.filterable">
              <dateFilterTemplate
                v-if="col.filterCell === dateFilterTemplateSlot"
                :templateProps="getDateFilterProps(col).templateProps"
              />

              <dropDownlistTemplate
                v-if="col.filterCell === dropdownListFilterTemplateSlot"
                :templateProps="getDropdownFilterProps(col).templateProps"
              />

              <component
                v-else-if="col.filterCell && typeof col.filterCell !== 'string'"
                :is="FilterCellRenderer"
                :col="col"
              />

              <textFilterTemplate
                v-if="col.filterCell === textFilterTemplateSlot || col.filterCell == undefined"
                :templateProps="getTextFilterProps(col).templateProps"
              />
            </template>
          </th>
        </tr>
      </thead>
      <tbody>
        <!-- grouped mode -->
        <template v-if="isGrouped">
          <template v-for="(item, idx) in groupedItems" :key="idx">
            <template v-if="!item.ancestors.some((k) => isGroupCollapsed(k))">
              <!-- group row -->
              <tr v-if="isGroupItem(item)" class="group-row">
                <td :colspan="localColumns?.length">
                  <div class="group-row-label" :style="{ paddingLeft: item.level * 20 + 'px' }">
                    <span
                      :class="getCollapseClassIcon(isGroupCollapsed(item.key))"
                      @click="toggleCollapse(item.key)"
                    ></span>
                    <p class="group-label">{{ capitalizeTitleCol(item.label) }}</p>
                  </div>
                </td>
              </tr>

              <!-- data row -->
              <tr
                v-else
                :class="selectedRowClass(item.row)"
                @click="selectionChange($event, item.row)"
              >
                <td v-for="(col, colIdx) in visibleColumns" :key="colIdx">
                  <!-- 1. Slot provided by the parent: <template #cell-isActive="{ row, value }"> -->
                  <slot
                    v-if="$slots[`cell-${col.field}`]"
                    :name="`cell-${col.field}`"
                    :row="item.row"
                    :value="cellValue(item.row, col)"
                    :column="col"
                  />

                  <!-- 2. Custom component or render function from col.cell -->
                  <component
                    v-else-if="col.cell && typeof col.cell !== 'string'"
                    :is="CellRenderer"
                    :col="col"
                    :row="item.row"
                  />

                  <!-- 3. Default text -->
                  <template v-else>
                    {{ displayCell(col, item.row) }}
                  </template>
                </td>
              </tr>
            </template>
          </template>
        </template>

        <!-- flat mode -->
        <template v-else>
          <tr
            v-for="(row, rowIdx) in pageRows"
            :key="rowIdx"
            :class="selectedRowClass(row)"
            @click="selectionChange($event, row)"
          >
            <td v-for="(col, colIdx) in visibleColumns" :key="colIdx">
              <!-- 1. Slot provided by the parent: <template #cell-isActive="{ row, value }"> -->
              <slot
                v-if="$slots[`cell-${col.field}`]"
                :name="`cell-${col.field}`"
                :row="row"
                :value="cellValue(row, col)"
                :column="col"
              />

              <!-- 2. Custom component or render function from col.cell -->
              <component
                v-else-if="col.cell && typeof col.cell !== 'string'"
                :is="CellRenderer"
                :col="col"
                :row="row"
              />

              <!-- 3. Default text -->
              <template v-else>
                {{ displayCell(col, row) }}
              </template>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
  <div class="t-footer-container">
    <div class="t-footer-pagination">
      <span
        class="fa-solid fa-angles-left"
        @click="firstPage"
        :class="isFirstPage ? 't-disable-change-page' : 't-change-page'"
      ></span>
      <span
        class="fa-solid fa-angle-left"
        @click="previousPage"
        :class="isFirstPage ? 't-disable-change-page' : 't-change-page'"
      ></span>
      <div class="t-page-number">
        <div
          class="t-page-number-item"
          :class="selectedPage == n ? 't-page-number-item-selected' : ''"
          v-for="n in visiblePages"
          :key="n"
          @click="selectPage(n)"
        >
          {{ n }}
        </div>
      </div>
      <span
        class="fa-solid fa-angle-right"
        @click="nextPage"
        :class="isLastPage ? 't-disable-change-page' : 't-change-page'"
      ></span>
      <span
        class="fa-solid fa-angles-right"
        @click="lastPage"
        :class="isLastPage ? 't-disable-change-page' : 't-change-page'"
      ></span>
    </div>
    <div class="t-page-size-container">
      <select
        class="t-page-size"
        name="pageSize"
        id="pageSize"
        @change="onPageChange"
        :value="currentPageSize"
      >
        <option v-for="size in pageSizeOptions" :key="size" :value="size">{{ size }}</option>
      </select>
      <span>items per page</span>
    </div>
  </div>
</template>
<<<<<<< HEAD
=======

<!-- Loaded as a style block (not a script import) so it stays out of the type declarations -->
<style src="../../assets/style.css"></style>
>>>>>>> master
