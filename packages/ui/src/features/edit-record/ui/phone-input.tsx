import { cn } from "cn";
import { useState } from "react";
import type { ReactElement } from "react";
import { useFormat } from "@/shared/i18n";
import type { PhoneCountry } from "@/shared/lib";
import { phoneCountryOf, usePhoneCountries, phoneInputText, typedPhone } from "@/shared/lib";
import { CountrySelect } from "@/shared/ui/data";
import { BARE, Shell } from "./field-shell";
import type { FieldInputProps } from "./field-input";
import { textOf } from "../model/input-values";

export function PhoneInput(props: FieldInputProps): ReactElement {
  return <PhoneField key={usePhoneCountries().length} {...props} />;
}

function PhoneField(props: FieldInputProps): ReactElement {
  const format = useFormat();
  const [country, setCountry] = useState<PhoneCountry>(() =>
    phoneCountryOf(textOf(props.value), format.phoneCountry),
  );
  const [text, setText] = useState(() => phoneInputText(textOf(props.value), country));
  return (
    <div className="flex w-full gap-1.5">
      <CountrySelect
        value={country}
        compact={props.compact}
        onChange={(code) => {
          setCountry(code);
          const typed = typedPhone(text, code);
          setText(typed.text);
          props.onChange(typed.value);
        }}
      />
      <Shell compact={props.compact} status={props.status}>
        <input
          id={props.id}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          aria-invalid={props.invalid}
          aria-describedby={props.describedBy}
          onBlur={props.onBlur}
          value={text}
          onChange={(event) => {
            const typed = typedPhone(event.target.value, country);
            setText(typed.text);
            props.onChange(typed.value === "" ? null : typed.value);
          }}
          className={cn(BARE, "tabular-nums")}
        />
      </Shell>
    </div>
  );
}
