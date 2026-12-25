import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import EventDetail from '@/components/EventDetail';
import { eventById } from '@/lib/catalogue';
import { appOrigin } from '@/server/config';
import { builtCatalogue } from '@/server/static-catalogue';

export const dynamicParams = false;

type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return builtCatalogue().events.flatMap(({ id, other_ids = [] }) =>
    [id, ...other_ids].map((entry) => ({ id: entry }))
  );
}

async function loadEvent({ params }: Props) {
  const id = decodeURIComponent((await params).id);
  return eventById(builtCatalogue().events, id) || notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const event = await loadEvent(props);
  return {
    title: event.title,
    description: event.description,
    alternates: {
      canonical: `${appOrigin()}/events/${encodeURIComponent(event.id)}/`,
    },
  };
}

export default async function EventPage(props: Props) {
  return <EventDetail event={await loadEvent(props)} origin={appOrigin()} />;
}
