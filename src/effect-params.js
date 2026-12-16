// Builders for the controls an effect shows in its dialog.
export const slider = (name, label, min, max, value, unit = '') => ({ name, label, min, max, value, unit });
export const color = (name, label, value) => ({ name, label, value, type: 'color' });
export const check = (name, label, value) => ({ name, label, value, type: 'check' });
export const choice = (name, label, options) => ({ name, label, options, value: options[0][0] });
