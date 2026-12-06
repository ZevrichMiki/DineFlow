import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Brand, FoodImage } from '../components/ui';
import credits from '../data/product-photo-credits.json';

export function PhotoCredits() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash)
      document
        .getElementById(hash.slice(1))
        ?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [hash]);
  return (
    <main className="photo-credits-page">
      <header>
        <Brand />
        <Link to="/kiosk" className="button button-ghost">
          Back to menu
        </Link>
      </header>
      <div className="photo-credits-intro">
        <span className="eyebrow">THE PEOPLE BEHIND THE PHOTOS</span>
        <h1>Photo credits</h1>
        <p>
          Our menu uses real photographs of the corresponding dishes. Combo and family-meal photos
          show the main dish; read each description for the full meal inclusions and serving counts.
        </p>
        <p>
          The named photographers retain their image rights. Proportionally resized WebP copies
          retain the source photo’s license. Source links, license terms and the changes made are
          listed below.
        </p>
      </div>
      <div className="photo-credits-grid">
        {credits.products.map((product) => {
          const source = credits.sources.find((item) => item.id === product.sourceId)!;
          return (
            <article className="photo-credit-card" id={product.slug} key={product.slug}>
              <FoodImage
                src={`/assets/products/${product.slug}.webp`}
                alt={product.name}
                sizes="(max-width: 600px) 90vw, (max-width: 900px) 45vw, 380px"
              />
              <div>
                <h2>{product.name}</h2>
                {product.depicts === 'main-dish' && (
                  <p className="photo-credit-scope">Main dish shown</p>
                )}
                <p>
                  <a href={source.pageUrl} target="_blank" rel="noreferrer">
                    {source.title}
                  </a>
                </p>
                <p>
                  Photo by{' '}
                  {source.authorUrl ? (
                    <a href={source.authorUrl} target="_blank" rel="noreferrer">
                      {source.author}
                    </a>
                  ) : (
                    source.author
                  )}{' '}
                  ·{' '}
                  <a href={source.licenseUrl} target="_blank" rel="noreferrer">
                    {source.license}
                  </a>
                </p>
                <p className="photo-credit-changes">{product.adaptations}</p>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
