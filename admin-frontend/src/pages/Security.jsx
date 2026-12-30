import { useState } from 'react';
import api, { errorText } from '../api/axios';
import { MfaConfirmation } from '../components/Confirmation';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { expiredText, Enroll, RecoveryCodes } from '../components/mfa';
import Overlay from '../components/Overlay';
import { Alert, Loader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';
import { bilingual, tr } from '../utils/i18n';

const STATUS = bilingual({ active: ['აქტიური', 'Active'], expired: ['ვადაგასული', 'Expired'], revoked: ['გაუქმებული', 'Revoked'] });
const STATUS_PILL = { active: 'pill-success', expired: 'pill-neutral', revoked: 'pill-danger' };

const Device = ({ device, onRevoke, busy }) => {
  const className = STATUS_PILL[device.status];
  const label = STATUS[device.status];
  return (
    <li className="device">
      <div className="device-head">
        <Icon name={/Android|iOS/.test(device.os) ? 'smartphone' : 'monitor'} size={20} />
        <strong>{device.deviceName}</strong>
        <span className={`pill ${className}`}>{label}</span>
        {device.current && <span className="pill no-dot pill-info">{tr('ეს მოწყობილობა', 'This device')}</span>}
      </div>
      <dl className="summary-details">
        <div><dt>{tr('დამახსოვრების თარიღი', 'Remembered on')}</dt><dd>{longDateTime(device.createdAt)}</dd></div>
        <div><dt>{tr('ბოლო გამოყენება', 'Last used')}</dt><dd>{device.lastUsedAt ? longDateTime(device.lastUsedAt) : '-'}</dd></div>
        <div><dt>{tr('ვადის გასვლის თარიღი', 'Expires on')}</dt><dd>{longDateTime(device.expiresAt)}</dd></div>
      </dl>
      {device.status === 'active' && <button type="button" className="btn btn-sm" onClick={onRevoke} disabled={busy}>{tr('მოწყობილობის გაუქმება', 'Revoke device')}</button>}
    </li>
  );
};

/** პროფილი → უსაფრთხოება: Authenticator, აღდგენის კოდები, სანდო მოწყობილობები */
const Security = () => {
  const { staff, startSession } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [dialog, setDialog] = useState(null); // { type: 'replace' | 'enroll' | 'recovery' | 'codes', ... }
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useRequest((signal) => api.get('/admin-auth-device-list', { signal }).then((r) => r.data), '', { keep: true });
  const close = () => setDialog(null);
  const revoke = async (path, title, message) => {
    setBusy(true);
    const done = await confirmAction(() => api.delete(path), { title, message, confirmText: tr('მოწყობილობის გაუქმება', 'Revoke device'), cancelText: tr('დახურვა', 'Close') });
    setBusy(false);
    if (!done) return;
    toast({ title: tr('წვდომა გაუქმდა', 'Access revoked'), description: tr('შემდეგ შესვლაზე კოდი მოითხოვება', 'A code will be required at the next sign-in') });
    reload();
  };
  const active = data?.devices.filter((d) => d.status === 'active').length;
  return (
    <section className="card card-pad">
      <h2 className="card-title">{tr('უსაფრთხოება', 'Security')}</h2>
      {error ? (
        <LoadError error={error} reload={reload} />
      ) : !data ? (
        <Loader />
      ) : (
        <div className="form-stack">
          <dl className="summary-details">
            <div><dt>{tr('ორეტაპიანი ავტორიზაცია', 'Two-factor authentication')}</dt><dd><span className="pill pill-success">{tr('ჩართულია', 'On')}</span></dd></div>
            <div><dt>{tr('ჩართვის თარიღი', 'Turned on')}</dt><dd>{staff.mfaEnrolledAt ? longDateTime(staff.mfaEnrolledAt) : '-'}</dd></div>
            <div><dt>{tr('დარჩენილი აღდგენის კოდები', 'Recovery codes left')}</dt><dd>{data.recoveryCodesLeft}</dd></div>
          </dl>
          {data.recoveryCodesLeft < 3 && <Alert type="warning">{tr('აღდგენის კოდები მთავრდება - შექმენით ახალი.', 'You are running out of recovery codes - create new ones.')}</Alert>}
          <div className="form-actions">
            <button type="button" className="btn btn-sm" onClick={() => setDialog({ type: 'replace' })}><Icon name="smartphone" size={15} />{tr(' Authenticator-ის შეცვლა', ' Change authenticator')}</button>
            <button type="button" className="btn btn-sm" onClick={() => setDialog({ type: 'recovery' })}><Icon name="refresh" size={15} />{tr(' ახალი აღდგენის კოდები', ' New recovery codes')}</button>
          </div>
          <h3 className="card-title">{tr('სანდო მოწყობილობები', 'Trusted devices')}</h3>
          <p className="muted">{tr('ამ ბრაუზერებში პაროლის შემდეგ კოდი ', 'In these browsers no code is asked after the password for ')}{data.trustedDeviceDays}{tr(' დღე აღარ მოითხოვება. პაროლის ან Authenticator-ის შეცვლა ყველას აუქმებს.', ' days. Changing the password or the authenticator cancels all of them.')}</p>
          <ul className="devices">
            {data.devices.map((d) => (
              <Device key={d._id} device={d} busy={busy} onRevoke={() => revoke(`/admin-auth-device-revoke/${d._id}`, tr('მოწყობილობის გაუქმება', 'Revoke device'), tr(`${d.deviceName}: შემდეგ შესვლაზე კოდი მოითხოვება.`, `${d.deviceName}: a code will be required at the next sign-in.`))} />
            ))}
            {!data.devices.length && <li className="muted">{tr('დამახსოვრებული მოწყობილობა არ არის', 'No remembered devices')}</li>}
          </ul>
          {active > 0 && (
            <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => revoke('/admin-auth-device-revoke-all', tr('ყველა მოწყობილობის გაუქმება', 'Revoke all devices'), tr('ყველა ბრაუზერში შემდეგ შესვლაზე კოდი მოითხოვება.', 'A code will be required at the next sign-in in every browser.'))}>
              {tr('ყველა მოწყობილობის გაუქმება', 'Revoke all devices')}
            </button>
          )}
        </div>
      )}
      <Overlay open={Boolean(dialog)} onClose={close} side="center" title={{ replace: tr('Authenticator-ის შეცვლა', 'Change authenticator'), enroll: tr('ორეტაპიანი ავტორიზაციის გააქტიურება', 'Turn on two-factor authentication') }[dialog?.type] || tr('აღდგენის კოდები', 'Recovery codes')}>
        {dialog?.type === 'replace' && (
          <MfaConfirmation allowRecovery submitText={tr('გაგრძელება', 'Continue')} onCancel={close} onConfirm={async (form) => setDialog({ type: 'enroll', challenge: (await api.post('/admin-auth-mfa-replace', form)).data.challenge })}>
            <Alert type="info">{tr('მიმდინარე Authenticator მოქმედებს, სანამ ახალს არ დაადასტურებთ. შემდეგ სხვა სესიები და სანდო მოწყობილობები გაუქმდება.', 'The current authenticator works until you confirm the new one. Other sessions and trusted devices are then cancelled.')}</Alert>
          </MfaConfirmation>
        )}
        {dialog?.type === 'enroll' && (
          <Enroll
            challenge={dialog.challenge}
            verified
            onEnabled={startSession}
            onDone={() => {
              close();
              reload();
              toast({ title: tr('Authenticator შეიცვალა', 'Authenticator changed') });
            }}
            onExpired={() => {
              close();
              toast({ type: 'error', title: expiredText() });
            }}
          />
        )}
        {dialog?.type === 'recovery' && (
          <MfaConfirmation submitText={tr('ახალი კოდების შექმნა', 'Create new codes')} onCancel={close} onConfirm={async (form) => setDialog({ type: 'codes', codes: (await api.post('/admin-auth-mfa-recovery-codes', form)).data.recoveryCodes })}>
            <Alert type="info">{tr('ძველი აღდგენის კოდები აღარ იმოქმედებს.', 'The old recovery codes will stop working.')}</Alert>
          </MfaConfirmation>
        )}
        {dialog?.type === 'codes' && (
          <RecoveryCodes
            codes={dialog.codes}
            doneText={tr('დასრულება', 'Done')}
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
