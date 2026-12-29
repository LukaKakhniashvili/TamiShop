import { errorText } from '../api/axios';
import Icon from './Icon';
import { EmptyState } from './ui';

const LoadError = ({ error, reload }) => (
  <EmptyState icon="alert" title="მონაცემები ვერ ჩაიტვირთა" text={errorText(error)}>
    <button type="button" className="btn btn-primary" onClick={reload}>
      <Icon name="refresh" size={17} /> თავიდან ცდა
    </button>
  </EmptyState>
);
export default LoadError;
