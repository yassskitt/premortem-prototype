import { useId } from "react";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

interface Common {
  label: ReactNode;
  hint?: ReactNode;
  /** Display face, larger: for the decision's name. */
  display?: boolean;
  /** Turns the underline accent. */
  invalid?: boolean;
  /** Shows "n / maxLength" beside the hint. */
  showCount?: boolean;
}

type InputProps = Common & Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & { multiline?: false; select?: false };
type TextareaProps = Common & TextareaHTMLAttributes<HTMLTextAreaElement> & { multiline: true; select?: false };
/** A choice from a list: its <option>s are the children. */
type SelectProps = Omit<Common, "showCount" | "display"> &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> & { select: true; multiline?: false };

export type FieldProps = InputProps | TextareaProps | SelectProps;

/** An underline field: a 2px ink line, no box. */
export function Field(props: FieldProps) {
  const generated = useId();
  const { label, hint, invalid, className, id = generated } = props;
  const display = !props.select && props.display;
  const hintId = `${id}-hint`;
  const maxLength = props.select ? undefined : props.maxLength;
  const counted = !props.select && props.showCount && maxLength !== undefined;
  const shared = {
    id,
    "aria-invalid": invalid ? true : undefined,
    "aria-describedby": hint ? hintId : undefined,
  };

  let control;
  let length = 0;
  if (props.select) {
    const { label: _l, hint: _h, invalid: _i, select: _s, multiline: _m, className: _c, ...rest } = props;
    control = <select {...rest} {...shared} />;
  } else if (props.multiline) {
    const { label: _l, hint: _h, display: _d, invalid: _i, showCount: _s, multiline: _m, className: _c, ...rest } = props;
    control = <textarea rows={2} {...rest} {...shared} />;
    length = String(rest.value ?? rest.defaultValue ?? "").length;
  } else {
    const { label: _l, hint: _h, display: _d, invalid: _i, showCount: _s, multiline: _m, className: _c, ...rest } = props;
    control = <input type="text" {...rest} {...shared} />;
    length = String(rest.value ?? rest.defaultValue ?? "").length;
  }

  return (
    <div
      className={["ae-field", display && "ae-field-display", className].filter(Boolean).join(" ")}
      data-invalid={invalid ? "true" : undefined}
    >
      <label htmlFor={id}>{label}</label>
      {control}
      {(hint || counted) && (
        <span className="ae-field-meta">
          <span id={hintId}>{hint}</span>
          {counted && (
            <span className="ae-field-count">
              {length} / {maxLength}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
