interface Exact {
  readonly units: bigint;
  readonly scale: number;
}
export declare function exactOf(value: unknown): Exact | undefined;
export declare function compareExact(left: Exact, right: Exact): number;
type Id = string | number;
export declare function isId(value: unknown): value is Id;
export declare function compositeKeyParts(id: Id): readonly Id[] | undefined;
export declare function nameWords(name: string): string[];
export declare function withAcronym(word: string): string;
export declare function labelFromName(name: string): string;
export declare function isRecord(value: unknown): value is Record<string, unknown>;
export declare function isEmptyValue(value: unknown): boolean;
export declare function imageWord(word: string): string | undefined;
export declare function isCodeWord(word: string | undefined): boolean;
export declare function isEventDateName(name: string): boolean;
export {};