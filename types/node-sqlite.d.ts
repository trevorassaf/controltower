declare module "node:sqlite" {
  export type SQLInputValue =
    | null
    | number
    | bigint
    | string
    | NodeJS.ArrayBufferView;

  export interface StatementResultingChanges {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  }

  export class StatementSync {
    get(...namedOrAnonymousParameters: SQLInputValue[]): Record<string, unknown> | undefined;
    all(...namedOrAnonymousParameters: SQLInputValue[]): Array<Record<string, unknown>>;
    run(...namedOrAnonymousParameters: SQLInputValue[]): StatementResultingChanges;
  }

  export class DatabaseSync {
    constructor(location: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
