import { registerRootComponent } from 'expo';
import { registerBackgroundNotificationHandler } from './src/utils/notifications';
import App from './App';

registerBackgroundNotificationHandler();
registerRootComponent(App);
