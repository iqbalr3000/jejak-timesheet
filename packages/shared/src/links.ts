// Stops at "](", so a Markdown link that shows its own address is two addresses, not one.
export const URL_PATTERN = /https?:\/\/(?:(?!\]\()[^\s<>"])+/g;
