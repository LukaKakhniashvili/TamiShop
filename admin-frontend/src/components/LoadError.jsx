import { errorText } from '../api/axios';
import Icon from './Icon';
import { EmptyState } from './ui';
import { tr } from '../utils/i18n';

const LoadError = ({ error, reload }) => (
  <EmptyState icon="alert" title={tr('მონაცემები ვერ ჩაიტვირთა', 'Could not load the data')} text={errorText(error)}>
    <button type="button" className="btn btn-primary" onClick={reload}>
      <Icon name="refresh" size={17} />{tr(' თავიდან ცდა', ' Try again')}
    </button>
  </EmptyState>
);
export default LoadError;
