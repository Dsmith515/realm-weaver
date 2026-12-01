/** Pages with room for the footer on a phone too. Elsewhere a phone keeps the credit in the menu drawer. */
export function hasPhoneFooter(pathname: string): boolean {
  return pathname === '/' || pathname === '/about'
}
