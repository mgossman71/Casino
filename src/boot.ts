/** Picks the app for this device: touch-first 2D on phones and tablets, full 3D on computers. Phones never download three.js. */
import { isMobileDevice } from './core/device';

if (isMobileDevice()) void import('./m/app');
else void import('./v2/app');
