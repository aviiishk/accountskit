import { notFound } from 'next/navigation';

/** Any address without a page. It has a group of its own because the server cannot answer 404 from inside the menu. */
export default function Missing() {
  notFound();
}
