import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { Alert, EmptyState } from '../components/ui';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';

/** წერილის ბმული. ღილაკი სავალდებულოა: საფოსტო სერვისი ბმულებს თავად ხსნის და შემთხვევით გამოწერას ვერ გააუქმებს */
const Unsubscribe = () => {
  const [params] = useSearchParams();
  const [state, setState] = useState({ busy: false, error: '', done: false });
  useSeo({ title: t('გამოწერის გაუქმება'), noindex: true });
  const submit = async () => {
    setState({ busy: true, error: '', done: false });
    try {
      await api.post('/marketing-unsubscribe', { token: params.get('token') });
      setState({ busy: false, error: '', done: true });
    } catch (err) {
      setState({ busy: false, error: errorText(err), done: false });
    }
  };
  return (
    <div className="container page">
      {state.done ? <EmptyState icon="check" title={t('გამოწერა გაუქმდა')} text={t('სარეკლამო წერილები აღარ მოგივათ. შეკვეთის შეტყობინებებს კვლავ მიიღებთ.')}><Link to="/" className="btn btn-primary">{t('მთავარ გვერდზე დაბრუნება')}</Link></EmptyState> : (
        <EmptyState icon="mail" title={t('გამოწერის გაუქმება')} text={t('აღარ გსურთ სიახლეებისა და შეთავაზებების მიღება ამ არხით?')}><Alert>{state.error}</Alert><button type="button" className="btn btn-primary" disabled={state.busy} onClick={submit}>{t('გამოწერის გაუქმება')}</button></EmptyState>
      )}
    </div>
  );
};
export default Unsubscribe;
