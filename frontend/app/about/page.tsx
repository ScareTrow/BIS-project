import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { buttonClassName } from '@/components/ui/Button';
import AboutContent from '@/components/layout/AboutContent';
import Link from 'next/link';

export default function AboutPage() {
  return <PageContainer width="content">
    <PageHeader title="О проекте ASAR" description="Платформа взаимопомощи: люди просят о помощи и помогают тем, кто рядом." />
    <AboutContent />
    <div><Link href="/" className={buttonClassName({ size: 'sm' })}>К объявлениям</Link></div>
  </PageContainer>;
}
