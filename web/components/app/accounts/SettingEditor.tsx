"use client";

import { useId, useState } from "react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { EditDialog } from "@/components/ui/EditDialog";
import { Icon } from "@/components/ui/Icon";
import { Segmented } from "@/components/ui/Segmented";
import { TextField } from "@/components/ui/TextField";
import { LABEL_MAX } from "@/lib/app-data/connectInput";
import {
  RECOMMENDED,
  brokerSymbolError,
  checkAccountEdit,
  cleanSymbol,
  dailyLossAdvice,
  minRiskRewardAdvice,
  openTradesAdvice,
  riskAdvice,
  symbolError,
  type AccountEdit,
  type AdviceContext,
  type DailyLossUnit,
} from "@/lib/app-data/accountSettings";
import { formatMoney } from "@/lib/format";
import { updateAccount } from "@/lib/app-data/accountSettingsActions";
import type { AccountDetailData, RiskRowKey } from "./accountDetailData";
import s from "./SettingEditor.module.css";

/** What the trader is changing: a risk rule, the name, or one symbol mapping (null: a new one). */
export type EditTarget = { kind: "label" } | { kind: RiskRowKey } | { kind: "mapping"; ours: string | null };

type EditorProps = { data: AccountDetailData; onClose: () => void };

/**
 * One setting's editor (PRD §6.2, §6.3), in a dialog on desktop and a sheet on phones. Values are
 * checked here as they're saved and again on the server; on success the server refreshes the page
 * and the dialog closes.
 */
export function SettingEditor({ target, data, onClose }: EditorProps & { target: EditTarget }) {
  const context = adviceContext(data);
  switch (target.kind) {
    case "label":
      return <LabelEditor data={data} onClose={onClose} />;
    case "riskPct":
      return (
        <NumberEditor
          data={data}
          onClose={onClose}
          field="riskPct"
          title="Risk per trade"
          text="The share of the balance this account loses if a trade's stop loss is hit. Trill sizes every order on it."
          label="Percent of balance"
          hint={`Recommended: ${RECOMMENDED.riskPctMax}% or less.`}
          initial={data.settings.riskPct}
          advise={(n) => riskAdvice(n, context)}
        />
      );
    case "maxOpenTrades":
      return (
        <NumberEditor
          data={data}
          onClose={onClose}
          field="maxOpenTrades"
          title="Max open trades"
          text="Every position open on this account counts. At the limit, new signals skip this account."
          label="Open positions"
          hint={`Recommended: ${RECOMMENDED.maxOpenTradesMax} or fewer.`}
          initial={data.settings.maxOpenTrades}
          advise={(n) => openTradesAdvice(n, context)}
          whole
        />
      );
    case "minRiskReward":
      return (
        <NumberEditor
          data={data}
          onClose={onClose}
          field="minRiskReward"
          title="Minimum R:R"
          text="Signals with a lower reward-to-risk ratio skip this account. 0 accepts any."
          label="Reward-to-risk"
          hint={`Recommended: ${RECOMMENDED.minRiskRewardMin} or more.`}
          initial={data.settings.minRiskReward}
          advise={minRiskRewardAdvice}
        />
      );
    case "maxDailyLoss":
      return <DailyLossEditor data={data} onClose={onClose} context={context} />;
    case "maxLot":
      return <MaxLotEditor data={data} onClose={onClose} />;
    case "allowedSymbols":
      return <AllowedSymbolsEditor data={data} onClose={onClose} />;
    case "mapping":
      return <MappingEditor data={data} onClose={onClose} ours={target.ours} />;
  }
}

function adviceContext(data: AccountDetailData): AdviceContext {
  return { riskPct: data.settings.riskPct, maxDailyLoss: data.settings.maxDailyLoss, balance: data.balance };
}

/**
 * Trill's warning for what's typed, once it's a value Trill accepts at all. Outside the
 * recommendation is allowed (PRD §20.9): the warning says what it means, and Save still saves.
 */
function adviceFor(input: unknown, advise: (edit: AccountEdit) => string | null): string | null {
  const checked = checkAccountEdit(input);
  return checked.ok ? advise(checked.edit) : null;
}

/** Sends a checked change; closes on success, keeps the dialog open with the reason otherwise. */
function useSave(accountId: string, onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(edit: unknown) {
    setBusy(true);
    setError(null);
    const result = await updateAccount(accountId, edit).catch(() => ({
      ok: false as const,
      message: "Trill couldn't reach the server. Try again.",
    }));
    if (result.ok) {
      onClose();
      return;
    }
    setError(result.message);
    setBusy(false);
  }

  return { busy, error, save };
}

/** Checks `input` and saves it, or puts the problem under the field. */
function submit(input: unknown, setFieldError: (message: string) => void, save: (edit: unknown) => void) {
  const checked = checkAccountEdit(input);
  if (!checked.ok) {
    setFieldError(checked.message);
    return;
  }
  save(checked.edit);
}

function LabelEditor({ data, onClose }: EditorProps) {
  const [label, setLabel] = useState(data.label);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { busy, error, save } = useSave(data.id, onClose);
  const id = useId();
  return (
    <EditDialog
      title="Rename account"
      busy={busy}
      error={error}
      onCancel={onClose}
      onSave={() => submit({ field: "label", value: label }, setFieldError, save)}
    >
      <TextField
        id={`${id}-label`}
        label="Account name"
        hint="Only you see this name. Past signals keep the name they ran under."
        autoComplete="off"
        maxLength={LABEL_MAX}
        value={label}
        onChange={(event) => {
          setLabel(event.target.value);
          setFieldError(null);
        }}
        error={fieldError}
      />
    </EditDialog>
  );
}

function NumberEditor({
  data,
  onClose,
  field,
  title,
  text,
  label,
  hint,
  initial,
  advise,
  whole = false,
}: EditorProps & {
  field: "riskPct" | "maxOpenTrades" | "minRiskReward";
  title: string;
  text: string;
  label: string;
  hint: string;
  initial: number;
  /** The warning for a value outside the recommendation. */
  advise: (value: number) => string | null;
  whole?: boolean;
}) {
  const [value, setValue] = useState(String(initial));
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { busy, error, save } = useSave(data.id, onClose);
  const id = useId();
  const advice = adviceFor({ field, value }, (edit) => ("value" in edit && typeof edit.value === "number" ? advise(edit.value) : null));
  return (
    <EditDialog
      title={title}
      text={text}
      busy={busy}
      error={error}
      onCancel={onClose}
      onSave={() => submit({ field, value }, setFieldError, save)}
    >
      <TextField
        id={`${id}-${field}`}
        label={label}
        hint={hint}
        inputMode={whole ? "numeric" : "decimal"}
        autoComplete="off"
        className={s.number}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setFieldError(null);
        }}
        error={fieldError}
        note={advice}
      />
    </EditDialog>
  );
}

const LOSS_UNITS = [
  { value: "percent", label: "Percent" },
  { value: "amount", label: "Amount" },
] as const;

function DailyLossEditor({ data, onClose, context }: EditorProps & { context: AdviceContext }) {
  const current = data.settings.maxDailyLoss;
  const [unit, setUnit] = useState<DailyLossUnit>(current.unit);
  const [value, setValue] = useState(String(current.value));
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { busy, error, save } = useSave(data.id, onClose);
  const id = useId();
  const advice = adviceFor({ field: "maxDailyLoss", unit, value }, (edit) =>
    edit.field === "maxDailyLoss" ? dailyLossAdvice(edit, context) : null,
  );
  const share = RECOMMENDED.dailyLossPctMax;
  const hint =
    unit === "percent" || data.balance == null || !data.currency
      ? `Recommended: ${share}% of the balance or less.`
      : `Recommended: ${formatMoney((data.balance * share) / 100, data.currency, 0)} or less, ${share}% of the balance.`;
  return (
    <EditDialog
      title="Max daily loss"
      text="Once the day's closed and open losses reach this, Trill places no new trades on this account for the rest of the day."
      busy={busy}
      error={error}
      onCancel={onClose}
      onSave={() => submit({ field: "maxDailyLoss", unit, value }, setFieldError, save)}
    >
      <Segmented
        legend="Measured as"
        name={`${id}-unit`}
        value={unit}
        options={LOSS_UNITS}
        onChange={(next) => {
          setUnit(next);
          setFieldError(null);
        }}
      />
      <TextField
        id={`${id}-value`}
        label={unit === "percent" ? "Percent of balance" : `Amount in ${data.currency || "the account's currency"}`}
        hint={hint}
        inputMode="decimal"
        autoComplete="off"
        className={s.number}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setFieldError(null);
        }}
        error={fieldError}
        note={advice}
      />
    </EditDialog>
  );
}

const CAP_CHOICES = [
  { value: "none", label: "No cap" },
  { value: "cap", label: "Cap" },
] as const;

function MaxLotEditor({ data, onClose }: EditorProps) {
  const current = data.settings.maxLot;
  const [mode, setMode] = useState<"none" | "cap">(current == null ? "none" : "cap");
  const [value, setValue] = useState(current == null ? "" : String(current));
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { busy, error, save } = useSave(data.id, onClose);
  const id = useId();
  return (
    <EditDialog
      title="Max lot size"
      text="The largest order Trill places on this account, whatever the risk works out to."
      busy={busy}
      error={error}
      onCancel={onClose}
      onSave={() => submit({ field: "maxLot", value: mode === "none" ? null : value }, setFieldError, save)}
    >
      <Segmented
        legend="Lot size"
        name={`${id}-mode`}
        value={mode}
        options={CAP_CHOICES}
        onChange={(next) => {
          setMode(next);
          setFieldError(null);
        }}
      />
      {mode === "cap" && (
        <TextField
          id={`${id}-lots`}
          label="Lots"
          hint="Any size up to what your broker allows for the symbol."
          inputMode="decimal"
          autoComplete="off"
          className={s.number}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setFieldError(null);
          }}
          error={fieldError}
        />
      )}
    </EditDialog>
  );
}

const ALLOW_CHOICES = [
  { value: "all", label: "All symbols" },
  { value: "only", label: "Only these" },
] as const;

function AllowedSymbolsEditor({ data, onClose }: EditorProps) {
  const current = data.settings.allowedSymbols;
  const [mode, setMode] = useState<"all" | "only">(current.length === 0 ? "all" : "only");
  const [symbols, setSymbols] = useState<string[]>(current);
  const [draft, setDraft] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { busy, error, save } = useSave(data.id, onClose);
  const id = useId();
  // The account's mapped symbols first: they're the ones it can trade.
  const mapped = Object.keys(data.settings.symbolMap);
  const offers = [...new Set([...mapped, ...data.symbolSuggestions])].filter((x) => !symbols.includes(x)).slice(0, 8);

  /** Adds the typed symbol; false (with the reason shown) if it isn't one. */
  function add(text: string): boolean {
    const symbol = cleanSymbol(text);
    const problem = symbolError(symbol);
    if (problem) {
      setFieldError(problem);
      return false;
    }
    setSymbols((list) => (list.includes(symbol) ? list : [...list, symbol]));
    setDraft("");
    setFieldError(null);
    return true;
  }

  function onSave() {
    if (mode === "all") {
      submit({ field: "allowedSymbols", value: [] }, setFieldError, save);
      return;
    }
    let list = symbols;
    if (draft.trim()) {
      if (!add(draft)) return;
      list = [...symbols, cleanSymbol(draft)];
    }
    if (list.length === 0) {
      setFieldError("Add a symbol, or choose All symbols.");
      return;
    }
    submit({ field: "allowedSymbols", value: list }, setFieldError, save);
  }

  return (
    <EditDialog
      title="Allowed symbols"
      text="Signals on any other symbol skip this account."
      busy={busy}
      error={error}
      onCancel={onClose}
      onSave={onSave}
    >
      <Segmented
        legend="This account takes"
        name={`${id}-mode`}
        value={mode}
        options={ALLOW_CHOICES}
        onChange={(next) => {
          setMode(next);
          setFieldError(null);
        }}
      />
      {mode === "only" && (
        <>
          {symbols.length > 0 && (
            <ul className={s.chips} aria-label="Allowed symbols">
              {symbols.map((symbol) => (
                <li key={symbol} className={s.chip}>
                  {symbol}
                  <button
                    type="button"
                    className={s.chipRemove}
                    aria-label={`Remove ${symbol}`}
                    onClick={() => setSymbols((list) => list.filter((x) => x !== symbol))}
                  >
                    <Icon icon={Cancel01Icon} size={14} strokeWidth={2.2} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className={s.addRow}>
            <TextField
              id={`${id}-add`}
              label="Add a symbol"
              placeholder="e.g. XAUUSD"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className={s.symbolInput}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setFieldError(null);
              }}
              onKeyDown={(event) => {
                // Enter adds the symbol here instead of saving the whole list.
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (draft.trim()) add(draft);
                }
              }}
              error={fieldError}
            />
            <button type="button" className={s.addButton} onClick={() => draft.trim() && add(draft)}>
              Add
            </button>
          </div>
          {offers.length > 0 && (
            <div className={s.offers}>
              {offers.map((symbol) => (
                <button key={symbol} type="button" className={s.offer} onClick={() => add(symbol)}>
                  <span aria-hidden="true">+ </span>
                  <span className="sr-only">Add </span>
                  {symbol}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </EditDialog>
  );
}

function MappingEditor({ data, onClose, ours: editing }: EditorProps & { ours: string | null }) {
  const map = data.settings.symbolMap;
  const [ours, setOurs] = useState(editing ?? "");
  const [broker, setBroker] = useState(editing ? (map[editing] ?? "") : "");
  const [errors, setErrors] = useState<{ ours?: string; broker?: string }>({});
  const { busy, error, save } = useSave(data.id, onClose);
  const id = useId();
  const listId = `${id}-symbols`;
  const suggestions = data.symbolSuggestions.filter((x) => !(x in map) || x === editing);

  function without(key: string | null): Record<string, string> {
    return Object.fromEntries(Object.entries(map).filter(([k]) => k !== key));
  }

  function onSave() {
    const symbol = cleanSymbol(ours);
    const name = broker.trim();
    const next = { ours: symbolError(symbol) ?? undefined, broker: brokerSymbolError(name) ?? undefined };
    if (!next.ours && symbol !== editing && symbol in map) {
      next.ours = `${symbol} is already mapped to ${map[symbol]}. Change that one instead.`;
    }
    if (next.ours || next.broker) {
      setErrors(next);
      return;
    }
    submit({ field: "symbolMap", value: { ...without(editing), [symbol]: name } }, (m) => setErrors({ ours: m }), save);
  }

  return (
    <EditDialog
      title={editing ? `Map ${editing}` : "Add mapping"}
      text="Signals use Trill's name for a symbol; orders on this account use the broker's."
      busy={busy}
      error={error}
      extra={editing ? { label: "Remove mapping", onClick: () => void save({ field: "symbolMap", value: without(editing) }) } : undefined}
      onCancel={onClose}
      onSave={onSave}
    >
      <TextField
        id={`${id}-ours`}
        label="Trill symbol"
        placeholder="e.g. XAUUSD"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        list={listId}
        className={s.symbolInput}
        value={ours}
        onChange={(event) => {
          setOurs(event.target.value);
          setErrors((e) => ({ ...e, ours: undefined }));
        }}
        error={errors.ours}
      >
        <datalist id={listId}>
          {suggestions.map((symbol) => (
            <option key={symbol} value={symbol} />
          ))}
        </datalist>
      </TextField>
      <TextField
        id={`${id}-broker`}
        label="Broker symbol"
        placeholder="e.g. XAUUSDm"
        hint="Exactly as MetaTrader's Market Watch shows it."
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        className={s.symbolInput}
        value={broker}
        onChange={(event) => {
          setBroker(event.target.value);
          setErrors((e) => ({ ...e, broker: undefined }));
        }}
        error={errors.broker}
      />
    </EditDialog>
  );
}
