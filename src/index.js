import { detectAppMode } from './boot/detectAppMode';

if (detectAppMode() === 'player') {
  import('./player/PlayerRoot');
} else {
  import('./drive/DriveRoot');
}