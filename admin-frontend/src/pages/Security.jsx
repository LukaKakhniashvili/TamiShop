import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { EXPIRED_TEXT, Enroll, RecoveryCodes, useSubmit } from '../components/mfa';
import Overlay from '../components/Overlay';
import { Alert, Field, IconInput, Loader, PasswordInput, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';

/** მგრძნობიარე მოქმედებამდე ხელახალი დადასტურება: პაროლი და კოდი. children — დამატებითი ველები */
export const StepUp = ({ onConfirm, submitText = 'გაგრძელება', allowRecovery = false, children }) => {
  const [form, setForm] = useState({ password: '', code: '' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const { error, busy, submit } = useSubmit(
    () => onConfirm(form),
    () => setForm((f) => ({ ...f, code: '' }))
  );
  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      {children}
      <Alert>{error}</Alert>
      <Field label="თქვენი პაროლი"><PasswordInput value={form.password} onChange={set('password')} autoComplete="current-password" disabled={busy} /></Field>
      <Field label={allowRecovery ? 'Authenticator-ის ან აღდგენის კოდი' : 'Authenticator-ის კოდი'} hint="ყოველი კოდი ერთხელ მიიღება; თუ ახლახან გამოიყენეთ, დაელოდეთ შემდეგს.">
        <IconInput icon="shield" value={form.code} onChange={set('code')} inputMode={allowRecovery ? undefined : 'numeric'} autoComplete="one-time-code" maxLength={20} disabled={busy} />
      </Field>
      <Submit loading={busy} className="btn-primary" disabled={busy || !form.password || !form.code.trim()}>{submitText}</Submit>
    </form>
  );
};

const STATUS = { active: ['pill-success', 'აქტიური'], expired: ['pill-neutral', 'ვადაგასული'], revoked: ['pill-danger', 'გაუქმებული'] };

const Device = ({ device, onRevoke, busy }) => {
  const [className, label] = STATUS[device.status];
  return (
    <li className="device">
      <div className="device-head">
        <Icon name={/Android|iOS/.test(device.os) ? 'smartphone' : 'monitor'} size={20} />
        <strong>{device.deviceName}</strong>
        <span className={`pill ${className}`}>{label}</span>
        {device.current && <span className="pill no-dot pill-info">ეს მოწყობილობა</span>}
      </div>
      <dl className="summary-details">
        <div><dt>დამახსოვრების თარიღი</dt><dd>{longDateTime(device.createdAt)}</dd></div>
        <div><dt>ბოლო გამოყენება</dt><dd>{device.lastUsedAt ? longDateTime(device.lastUsedAt) : '—'}</dd></div>
        <div><dt>ვადის გასვლის თარიღი</dt><dd>{longDateTime(device.expiresAt)}</dd></div>
      </dl>
      {device.status === 'active' && <button type="button" className="btn btn-sm" onClick={onRevoke} disabled={busy}>მოწყობილობის გაუქმება</button>}
    </li>
  );
};

/** პროფილი → უსაფრთხოება: Authenticator, აღდგენის კოდები, სანდო მოწყობილობები */
const Security = () => {
  const { staff, startSession } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [dialog, setDialog] = useState(null); // { type: 'replace' | 'enroll' | 'recovery' | 'codes', ... }
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useRequest((signal) => api.get('/admin-auth-device-list', { signal }).then((r) => r.data), '', { keep: true });
  const close = () => setDialog(null);
  const revoke = async (path, title, message) => {
    if (!(await confirm({ title, message, confirmText: 'გაუქმება' }))) return;
    setBusy(true);
    try {
      await api.delete(path);
      toast({ title: 'წვდომა გაუქმდა', description: 'შემდეგ შესვლაზე კოდი მოითხოვება' });
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
    setBusy(false);
    reload();
  };
  const active = data?.devices.filter((d) => d.status === 'active').length;
  return (
    <section className="card card-pad">
      <h2 className="card-title">უსაფრთხოება</h2>
      {error ? (
        <LoadError error={error} reload={reload} />
      ) : !data ? (
        <Loader />
      ) : (
        <div className="form-stack">
          <dl className="summary-details">
            <div><dt>ორეტაპიანი ავტორიზაცია</dt><dd><span className="pill pill-success">ჩართულია</span></dd></div>
            <div><dt>ჩართვის თარიღი</dt><dd>{staff.mfaEnrolledAt ? longDateTime(staff.mfaEnrolledAt) : '—'}</dd></div>
            <div><dt>დარჩენილი აღდგენის კოდები</dt><dd>{data.recoveryCodesLeft}</dd></div>
          </dl>
          {data.recoveryCodesLeft < 3 && <Alert type="warning">აღდგენის კოდები მთავრდება — შექმენით ახალი.</Alert>}
          <div className="form-actions">
            <button type="button" className="btn btn-sm" onClick={() => setDialog({ type: 'replace' })}><Icon name="smartphone" size={15} /> Authenticator-ის შეცვლა</button>
            <button type="button" className="btn btn-sm" onClick={() => setDialog({ type: 'recovery' })}><Icon name="refresh" size={15} /> ახალი აღდგენის კოდები</button>
          </div>
          <h3 className="card-title">სანდო მოწყობილობები</h3>
          <p className="muted">ამ ბრაუზერებში პაროლის შემდეგ კოდი {data.trustedDeviceDays} დღე აღარ მოითხოვება. პაროლის ან Authenticator-ის შეცვლა ყველას აუქმებს.</p>
          <ul className="devices">
            {data.devices.map((d) => (
              <Device key={d._id} device={d} busy={busy} onRevoke={() => revoke(`/admin-auth-device-revoke/${d._id}`, 'მოწყობილობის გაუქმება', `${d.deviceName}: შემდეგ შესვლაზე კოდი მოითხოვება.`)} />
            ))}
            {!data.devices.length && <li className="muted">დამახსოვრებული მოწყობილობა არ არის</li>}
          </ul>
          {active > 0 && (
            <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => revoke('/admin-auth-device-revoke-all', 'ყველა მოწყობილობის გაუქმება', 'ყველა ბრაუზერში შემდეგ შესვლაზე კოდი მოითხოვება.')}>
              ყველა მოწყობილობის გაუქმება
            </button>
          )}
        </div>
      )}
      <Overlay open={Boolean(dialog)} onClose={close} side="center" title={{ replace: 'Authenticator-ის შეცვლა', enroll: 'ორეტაპიანი ავტორიზაციის გააქტიურება' }[dialog?.type] || 'აღდგენის კოდები'}>
        {dialog?.type === 'replace' && (
          <StepUp allowRecovery onConfirm={async (form) => setDialog({ type: 'enroll', challenge: (await api.post('/admin-auth-mfa-replace', form)).data.challenge })}>
            <Alert type="info">მიმდინარე Authenticator მოქმედებს, სანამ ახალს არ დაადასტურებთ. შემდეგ სხვა სესიები და სანდო მოწყობილობები გაუქმდება.</Alert>
          </StepUp>
        )}
        {dialog?.type === 'enroll' && (
          <Enroll
            challenge={dialog.challenge}
            verified
            onEnabled={startSession}
            onDone={() => {
              close();
              reload();
              toast({ title: 'Authenticator შეიცვალა' });
            }}
            onExpired={() => {
              close();
              toast({ type: 'error', title: EXPIRED_TEXT });
            }}
          />
        )}
        {dialog?.type === 'recovery' && (
          <StepUp submitText="ახალი კოდების შექმნა" onConfirm={async (form) => setDialog({ type: 'codes', codes: (await api.post('/admin-auth-mfa-recovery-codes', form)).data.recoveryCodes })}>
            <Alert type="info">ძველი აღდგენის კოდები აღარ იმოქმედებს.</Alert>
          </StepUp>
        )}
        {dialog?.type === 'codes' && (
          <RecoveryCodes
            codes={dialog.codes}
            doneText="დასრულება"
            onDone={() => {
              close();
              reload();
            }}
          />
        )}
      </Overlay>
    </section>
  );
};
export default Security;
