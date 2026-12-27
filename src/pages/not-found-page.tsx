import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <div className="text-center">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <Link
        className="auth-link mt-4"
        to="/"
      >
        Voltar ao início
      </Link>
    </div>
  )
}
