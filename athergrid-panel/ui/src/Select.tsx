import * as R from "@radix-ui/react-select";
import { lockPageScroll } from "./scrollLock";
import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type SelectHTMLAttributes,
  type ReactNode,
} from "react";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
type OptionProps = {
  value?: string | number;
  disabled?: boolean;
  children?: ReactNode;
};
function text(node: ReactNode): string {
  return Children.toArray(node)
    .map((v) =>
      isValidElement<OptionProps>(v) ? text(v.props.children) : String(v),
    )
    .join("");
}
export function Select({
  children,
  value,
  defaultValue,
  onChange,
  name,
  required,
  disabled,
  id,
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const options = Children.toArray(children)
    .filter(isValidElement<OptionProps>)
    .map((c) => ({
      value: String(c.props.value ?? text(c.props.children)),
      label: text(c.props.children),
      disabled: c.props.disabled,
    }));
  const [internal, setInternal] = useState(
      String(defaultValue ?? options[0]?.value ?? ""),
    ),
    [container, setContainer] = useState<HTMLElement | undefined>(),
    [open, setOpen] = useState(false),
    closingClick = useRef(false),
    trigger = useRef<HTMLButtonElement>(null);
  const unlock = useRef<(() => void) | undefined>(undefined);
  function changeOpen(next: boolean) {
    if (next) unlock.current ||= lockPageScroll();
    else { unlock.current?.(); unlock.current = undefined; }
    setOpen(next);
  }
  useEffect(() => () => unlock.current?.(), []);
  useLayoutEffect(() => {
    setContainer(trigger.current?.closest("dialog") || document.body);
  }, []);
  useEffect(() => {
    if (
      value === undefined &&
      !options.some((o) => o.value === internal) &&
      options.length
    )
      setInternal(options[0].value);
  }, [options.map((o) => o.value).join("|"), internal, value]);
  const current = String(value ?? internal),
    sentinel = "__atherpanel_empty__";
  return (
    <R.Root
      open={open}
      value={current || sentinel}
      onValueChange={(v) => {
        const next = v === sentinel ? "" : v;
        setInternal(next);
        onChange?.({
          target: { value: next, name: name || "" },
          currentTarget: { value: next, name: name || "" },
        } as ChangeEvent<HTMLSelectElement>);
      }}
      disabled={disabled}
      required={required}
      onOpenChange={changeOpen}
    >
      <input type="hidden" name={name} value={current} />
      <R.Trigger
        ref={trigger}
        id={id}
        className={`custom-select ${className || ""}`}
        aria-label={props["aria-label"] || name}
        aria-labelledby={props["aria-labelledby"]}
        style={{ pointerEvents: open ? "auto" : undefined }}
        onPointerDown={(event) => {
          closingClick.current = open;
          if (open) {
            event.preventDefault();
            changeOpen(false);
          }
        }}
        onClick={(event) => {
          // A touch click follows pointerdown; it must not reopen a just-closed menu.
          if (closingClick.current) {
            event.preventDefault();
            closingClick.current = false;
          }
        }}
      >
        <R.Value placeholder="Choose…" />
        <R.Icon>
          <ChevronDown size={15} />
        </R.Icon>
      </R.Trigger>
      <R.Portal container={container}>
        <R.Content
          className="select-popover"
          position="popper"
          sideOffset={5}
          collisionPadding={10}
        >
          <R.ScrollUpButton className="select-scroll">
            <ChevronUp size={14} />
          </R.ScrollUpButton>
          <R.Viewport>
            {options.map((o, i) => (
              <R.Item
                key={`${o.value}-${i}`}
                value={o.value || sentinel}
                disabled={o.disabled}
                className="select-option"
              >
                <R.ItemText>{o.label}</R.ItemText>
                <R.ItemIndicator>
                  <Check size={15} />
                </R.ItemIndicator>
              </R.Item>
            ))}
          </R.Viewport>
          <R.ScrollDownButton className="select-scroll">
            <ChevronDown size={14} />
          </R.ScrollDownButton>
        </R.Content>
      </R.Portal>
    </R.Root>
  );
}
