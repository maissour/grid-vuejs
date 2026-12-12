export interface GridColumns {
    title: string;
    field: string;
    hidden?: boolean;
    filterable?: boolean;
    format?: string;
    filterCell?: ((h: any, defaultRendering: any | null, props: GridFilterCellProps, listeners: any) => any) | string | any;
    cell?: ((h: any, defaultRendering: any | null, props: GridCellProps, listeners: any) => any) | string | any;
}

export interface SortState {
    field: string;
    direction: string
}

export interface FilterState {
    field: string;
    value: string
}

export interface GroupState {
  field: string
  title: string
}

export interface PageState {
    skip: number;
    take: number;
}

export interface PageChangeEvent {
    /** skip is the index of the page's first row; take is skip + page size. */
    pageState: PageState;
    pageNumber: number;
}

/** Value of a row's `rowId` field. v-model:selection holds these. */
export type RowKey = string | number

export interface GridFilterCellProps {
    field: string;
    value: string;
    filterType: string;
}

export interface GridCellProps {
    dataItem: any, 
    field: string, 
    value: any, 
}

export interface IdTextDto {
    id: number;
    text: string;
}

export type GroupItem = { 
    type: 'group'; 
    key: string; 
    label: string; 
    level: number; 
    ancestors: string[] 
}
export type RowItem = { 
    type: 'row'; 
    row: Record<string, any>; 
    ancestors: string[] 
}
export type DisplayItem = GroupItem | RowItem

export enum SortDirection {
    ascending = "asc",
    descending = "desc",
}