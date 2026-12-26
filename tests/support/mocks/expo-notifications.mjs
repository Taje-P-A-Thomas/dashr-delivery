// Records what the app asks of expo-notifications without touching a device.
export const AndroidImportance = { DEFAULT: 3, HIGH: 4, MAX: 5 };
export const calls = [];
export const setNotificationHandler = (handler) => calls.push(['setNotificationHandler', handler]);
export const setNotificationChannelAsync = async (...args) => calls.push(['setNotificationChannelAsync', ...args]);
export const getPermissionsAsync = async () => ({ granted: true, canAskAgain: true });
export const requestPermissionsAsync = async () => ({ granted: true, canAskAgain: true });
export const scheduleNotificationAsync = async (request) => {
  calls.push(['scheduleNotificationAsync', request]);
  return 'notification-id';
};
