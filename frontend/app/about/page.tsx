import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { buttonClassName } from '@/components/ui/Button';
import Link from 'next/link';

export default function AboutPage() {
  return <PageContainer width="content">
    <PageHeader title="О проекте ASAR" description="Платформа взаимопомощи: люди просят о помощи и помогают тем, кто рядом." />
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Как это работает</h2>
      <ol className="list-decimal space-y-2 pl-5 text-gray-700">
        <li>Человек публикует заявку: категория, описание, точка на карте и фото. Модератор проверяет её и публикует.</li>
        <li>Другие пользователи видят заявку на карте или в списке и откликаются на странице заявки.</li>
        <li>Автор принимает одного или нескольких помощников — им открывается телефон автора, и они договариваются напрямую.</li>
        <li>Когда помощь получена, автор завершает заявку и при желании оценивает помощников.</li>
      </ol>
      <p className="text-gray-700">Ресурсы — бесплатные предложения вещей и помощи. Они публикуются сразу; связь с владельцем напрямую.</p>
      <p className="text-gray-700">SOS публикуется сразу и приходит людям поблизости в Telegram.</p>
    </section>
    <section className="card space-y-2">
      <h2 className="text-lg font-semibold">Приватность</h2>
      <p className="text-gray-700">Email никому не показывается. Телефон виден только с вашего согласия в заявке или принятым помощникам.
        Точка для оповещений рядом добровольная и не отображается публично.</p>
    </section>
    <div><Link href="/" className={buttonClassName({ size: 'sm' })}>Перейти к карте</Link></div>
  </PageContainer>;
}
