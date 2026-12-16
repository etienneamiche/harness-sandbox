
export type SearchUsersParams = {
  search?: string;
  /** @pattern ^-?(?:0|[1-9]\d*)$ */
  limit?: number | string;
};
