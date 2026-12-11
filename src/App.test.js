import { render, screen } from '@testing-library/react';
import App from './App';

jest.mock('./components/TelegramMessenger/TelegramMessenger', () => () => null);

beforeEach(() => {
  localStorage.removeItem('tg-drive-tv');
  delete window.TelegramDriveTV;
  document.body.classList.remove('tv-mode');
  window.history.replaceState({}, '', '/');
});

test('renders drive shell while Telegram client is connecting', () => {
  render(<App />);
  expect(screen.getAllByText(/Gram Safe/i).length).toBeGreaterThan(0);
  expect(screen.getByText(/Connecting to Telegram/i)).toBeInTheDocument();
});