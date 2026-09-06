import { ClientOnly } from '../ClientOnly';
import { RevenueScreen } from './RevenueScreen';

export default function Page() {
  return (
    <ClientOnly>
      <RevenueScreen />
    </ClientOnly>
  );
}
