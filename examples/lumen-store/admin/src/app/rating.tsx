import { defineKind } from "@admigo/ui";
import type { KindFilterProps, KindInputProps, KindValueProps } from "@admigo/ui";
import { useRef } from "react";
import type { CSSProperties, KeyboardEvent, ReactElement } from "react";

const STARS = [1, 2, 3, 4, 5] as const;
const MOST = STARS.length;
const STAR_PATH =
    "M8 1.6l1.98 4.02 4.43.64-3.2 3.12.75 4.41L8 11.71l-3.96 2.08.75-4.41-3.2-3.12 4.43-.64z";
const ROW: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 2 };
const FILLED: CSSProperties = { color: "var(--warning)" };
const EMPTY: CSSProperties = { color: "var(--border-strong)" };
const PICKER: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    marginInlineStart: -6,
};
const BUTTON: CSSProperties = {
    display: "grid",
    placeItems: "center",
    inlineSize: "var(--control-h)",
    blockSize: "var(--control-h)",
    padding: 0,
    border: 0,
    borderRadius: "var(--radius-sm)",
    background: "transparent",
    cursor: "pointer",
};

function starsText(value: number): string {
    return value === 1 ? "1 star" : `${String(value)} stars`;
}

function isStars(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MOST;
}

function Star({ filled, size }: { readonly filled: boolean; readonly size: number }): ReactElement {
    return (
        <svg
            aria-hidden
            viewBox="0 0 16 16"
            width={size}
            height={size}
            style={filled ? FILLED : EMPTY}
        >
            <path d={STAR_PATH} fill="currentColor" />
        </svg>
    );
}

function RatingIcon({ className }: { readonly className?: string }): ReactElement {
    return (
        <svg aria-hidden viewBox="0 0 16 16" className={className}>
            <path
                d={STAR_PATH}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.25}
                strokeLinejoin="round"
            />
        </svg>
    );
}

function Stars({ value, text }: KindValueProps<number>): ReactElement {
    return (
        <span role="img" aria-label={text} title={text} style={ROW}>
            {STARS.map((star) => (
                <Star key={star} filled={star <= value} size={13} />
            ))}
        </span>
    );
}

function StarPicker({
    id,
    label,
    value,
    describedBy,
    invalid,
    pick,
    clear,
    onBlur,
}: {
    readonly id?: string;
    readonly label: string;
    readonly value: number | null | undefined;
    readonly describedBy?: string | undefined;
    readonly invalid?: boolean;
    readonly pick: (value: number) => void;
    readonly clear?: () => void;
    readonly onBlur?: () => void;
}): ReactElement {
    const buttons = useRef<(HTMLButtonElement | null)[]>([]);
    const current = value ?? 0;
    const move = (event: KeyboardEvent, star: number) => {
        const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        const next = Math.min(MOST, Math.max(1, star + step));
        pick(next);
        buttons.current[next - 1]?.focus();
    };
    return (
        <div
            id={id}
            role="radiogroup"
            aria-label={label}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            style={PICKER}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.();
            }}
        >
            {STARS.map((star) => (
                <button
                    key={star}
                    ref={(button) => {
                        buttons.current[star - 1] = button;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={star === value}
                    aria-label={starsText(star)}
                    tabIndex={star === (value ?? 1) ? 0 : -1}
                    style={BUTTON}
                    onClick={() => (star === value && clear !== undefined ? clear() : pick(star))}
                    onKeyDown={(event) => move(event, star)}
                >
                    <Star filled={star <= current} size={16} />
                </button>
            ))}
        </div>
    );
}

function RatingInput({
    id,
    value,
    label,
    invalid,
    describedBy,
    onChange,
    onBlur,
}: KindInputProps<number>): ReactElement {
    return (
        <StarPicker
            id={id}
            label={label}
            value={value}
            invalid={invalid}
            describedBy={describedBy}
            pick={onChange}
            clear={() => onChange(null)}
            onBlur={onBlur}
        />
    );
}

function RatingFilter({ value, field, onCommit }: KindFilterProps<number>): ReactElement {
    return <StarPicker label={field.label} value={value} pick={onCommit} />;
}

export const rating = defineKind({
    name: "rating",
    match: (field) => field.format === "rating",
    parse: (value) => (isStars(value) ? value : undefined),
    text: starsText,
    icon: RatingIcon,
    cell: Stars,
    input: RatingInput,
    filter: { operators: ["eq"], input: RatingFilter },
});
