import { useEffect, useRef } from 'react';
import { tr } from '../utils/i18n';

const LENGTH = 6;
export const EMPTY_OTP = ' '.repeat(LENGTH); // ცარიელი უჯრა — გამოტოვება
export const isFullOtp = (value) => /^\d{6}$/.test(value);

/** 6-ნიშნა კოდი ცალკე უჯრებით: ჩასმა, ავტომატური გადასვლა, ისრები და Backspace. Enter ფორმას აგზავნის */
const OtpInput = ({ value, onChange, disabled, autoFocus = true, invalid, label = tr('6-ნიშნა კოდი', '6-digit code') }) => {
  const root = useRef(null);
  const focus = (i) => {
    const input = root.current?.children[Math.min(Math.max(i, 0), LENGTH - 1)];
    input?.focus();
    input?.select();
  };
  useEffect(() => {
    if (autoFocus && !disabled && value === EMPTY_OTP) focus(0); // გახსნისას და არასწორი კოდის შემდეგ
  }, [autoFocus, disabled, value]);

  const write = (at, digits) => {
    const start = digits.length >= LENGTH ? 0 : at;
    const next = [...value];
    [...digits.slice(0, LENGTH - start)].forEach((d, i) => (next[start + i] = d));
    onChange(next.join(''));
    focus(start + digits.length);
  };
  const onInput = (i) => (e) => {
    let digits = e.target.value.replace(/\D/g, '');
    if (digits.length === 2 && value[i] !== ' ') digits = digits.replace(value[i], ''); // შევსებულ უჯრაში ახალი ციფრი ძველს ცვლის
    if (digits) return write(i, digits);
    return onChange(value.slice(0, i) + ' ' + value.slice(i + 1));
  };
  const onKeyDown = (i) => (e) => {
    const move = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: LENGTH - 1 }[e.key];
    if (move !== undefined) {
      e.preventDefault();
      focus(move);
    } else if (e.key === 'Backspace' && value[i] === ' ' && i > 0) {
      e.preventDefault();
      onChange(value.slice(0, i - 1) + ' ' + value.slice(i));
      focus(i - 1);
    }
  };
  const onPaste = (i) => (e) => {
    e.preventDefault();
    const digits = e.clipboardData.getData('text').replace(/\D/g, '');
    if (digits) write(i, digits);
  };
  return (
    <div className="otp" role="group" aria-label={label} ref={root}>
      {[...value].map((digit, i) => (
        <input
          key={i}
          className="input"
          type="text"
          inputMode="numeric"
          autoComplete={i ? 'off' : 'one-time-code'}
          aria-label={tr(`ციფრი ${i + 1}`, `Digit ${i + 1}`)}
          aria-invalid={invalid || undefined}
          value={digit.trim()}
          onChange={onInput(i)}
          onKeyDown={onKeyDown(i)}
          onPaste={onPaste(i)}
          onFocus={(e) => e.target.select()}
          disabled={disabled}
        />
      ))}
    </div>
  );
};
export default OtpInput;
