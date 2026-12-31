import { errorText } from '../api/axios';
import AccessDenied from './AccessDenied';
import Icon from './Icon';
import { EmptyState } from './ui';
import { tr } from '../utils/i18n';

/** უფლების ნაკლებობა თავიდან ცდით არ გამოსწორდება, ამიტომ მას საკუთარი ტექსტი აქვს */
const LoadError = ({ error, reload }) => (error?.response?.data?.code === 'FORBIDDEN' ? <AccessDenied /> : (
  <EmptyState icon="alert" title={tr('მონაცემები ვერ ჩაიტვირთა', 'Could not load the data')} text={errorText(error)}>
    <button type="button" className="btn btn-primary" onClick={reload}>
      <Icon name="refresh" size={17} />{tr(' თავიდან ცდა', ' Try again')}
    </button>
  </EmptyState>
));
export default LoadError;
