export type ShopInventoryItemView = {
  id: string;
  name: string;
  unit: string;
  /** Count on hand, e.g. 12 or 2.5. */
  quantity: number;
  lowStockAt: number | null;
  /** True when a low level is set and the count is at or below it. */
  isLow: boolean;
  note: string;
  updatedAt: string;
};

export type ShopInventoryMovementView = {
  id: string;
  kind: 'IN' | 'OUT' | 'COUNT';
  /** Signed change to the count. */
  delta: number;
  /** The count right after this change. */
  balance: number;
  note: string;
  byName: string | null;
  createdAt: string;
};
