import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { buttonClassName } from '@/components/ui/Button';
import Link from 'next/link';

export default function AboutPage() {
  return <PageContainer width="content">
    <PageHeader title="О проекте ASAR" description="Платформа взаимопомощи: люди просят о помощи и помогают тем, кто рядом." />
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Как это работает</h2>
      <p className="text-gray-700">В ASAR два вида объявлений: «Нужна помощь» и «Предлагаю помощь». Их видно в ленте и на карте.</p>
      <ol className="list-decimal space-y-2 pl-5 text-gray-700">
        <li>Человек создаёт объявление по шагам: категория, описание, фото и точка на карте. Модератор проверяет его и публикует.</li>
        <li>На заявку откликаются. Автор принимает нужное число помощников — им открывается его телефон, и они договариваются напрямую.</li>
        <li>Предложение достаётся тому, кто первым нажмёт «Получить помощь». Автор видит получателя и связывается с ним.</li>
        <li>Когда помощь получена, автор завершает объявление, а участники могут оценить друг друга.</li>
      </ol>
      <p className="text-gray-700">Срочная заявка появляется в ленте сразу, а модератор проверяет её в первую очередь. ASAR не служба экстренной помощи: в опасной ситуации звоните 112.</p>
    </section>
    <section className="card space-y-2">
      <h2 className="text-lg font-semibold">Приватность</h2>
      <p className="text-gray-700">Email никому не показывается. Телефон видят только участники: принятые помощники или тот, кто забронировал предложение.
        Точка для оповещений рядом добровольная и не отображается публично.</p>
    </section>
    <div><Link href="/" className={buttonClassName({ size: 'sm' })}>К объявлениям</Link></div>
  </PageContainer>;
}
