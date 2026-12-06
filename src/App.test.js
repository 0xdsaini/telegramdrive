import { render, screen } from '@testing-library/react';
import App from './App';

jest.mock('./components/TelegramMessenger/TelegramMessenger', () => () => null);

test('renders drive shell and auth gate when not connected', () => {
  render(<App />);
  expect(screen.getByText(/phone/i)).toBeInTheDocument();
});