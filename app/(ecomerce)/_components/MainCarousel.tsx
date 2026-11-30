'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { TbArrowRight, TbChevronLeft, TbChevronRight } from 'react-icons/tb';
import { useBannerStore } from '@/stores/banner.store';
import { Banner, BannerButtonPosition } from '@/types/banner.types';

function getButtonOverlayClasses(position?: BannerButtonPosition): string {
  switch (position) {
    case 'bottom-center':
      return 'items-end justify-center px-4 sm:px-6 pb-5 sm:pb-12';
    case 'bottom-right':
      return 'items-end justify-end pl-4 pr-4 sm:pr-14 pb-5 sm:pb-12';
    case 'center':
      return 'items-center justify-center p-4 sm:p-6';
    case 'bottom-left':
    default:
      return 'items-end justify-start pl-4 sm:pl-14 pr-4 pb-5 sm:pb-12';
  }
}

export const MainCarousel = () => {
  const { banners, isLoading, fetchBanners } = useBannerStore();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [hasFetched, setHasFetched] = useState(() => banners.length > 0);
  const [loadedImages, setLoadedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    fetchBanners({ type: 'hero', isActive: true }, true).finally(() => {
      if (active) setHasFetched(true);
    });
    return () => {
      active = false;
    };
  }, [fetchBanners]);

  const markImageLoaded = useCallback((id: string) => {
    setLoadedImages((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  const activeHeroBanners = useMemo(() => {
    return banners.filter(
      (b): b is Banner & { imageUrl: string } =>
        b.type === 'hero' && b.isActive && Boolean(b.imageUrl),
    );
  }, [banners]);

  const isInitialLoading = !hasFetched && activeHeroBanners.length === 0;
  const showFallback = hasFetched && !isLoading && activeHeroBanners.length === 0;
  const totalSlides = activeHeroBanners.length > 0 ? activeHeroBanners.length : 1;

  const nextSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev >= totalSlides - 1 ? 0 : prev + 1));
  }, [totalSlides]);

  const prevSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev <= 0 ? totalSlides - 1 : prev - 1));
  }, [totalSlides]);

  useEffect(() => {
    if (!isHovered && totalSlides > 1) {
      const timer = setInterval(nextSlide, 5000);
      return () => clearInterval(timer);
    }
  }, [nextSlide, isHovered, totalSlides]);

  // Si cambia el total de slides y el slide actual está fuera de rango, resetear
  useEffect(() => {
    if (currentSlide >= totalSlides) {
      setCurrentSlide(0);
    }
  }, [totalSlides, currentSlide]);

  return (
    <div
      className={`relative w-full group overflow-hidden bg-brand-primary ${
        !showFallback
          ? 'aspect-[7/2] max-h-[500px]'
          : 'min-h-[300px] sm:min-h-[360px] lg:min-h-[400px] flex'
      }`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Carrusel Deslizante */}
      <div
        className={`${
          !showFallback
            ? 'absolute inset-0'
            : 'min-h-[300px] sm:min-h-[360px] lg:min-h-[400px]'
        } flex w-full h-full transition-transform duration-700 ease-out`}
        style={{ transform: `translateX(-${currentSlide * 100}%)` }}
      >
        {isInitialLoading ? (
          /* Skeleton elegante mientras cargan los banners desde el servidor (sin letras ni saltos) */
          <div
            aria-busy="true"
            aria-label="Cargando banners"
            className="min-w-full h-full flex-shrink-0 relative overflow-hidden bg-neutral-950"
          >
            <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-800/80 to-neutral-950 animate-pulse" />
          </div>
        ) : activeHeroBanners.length > 0 ? (
          activeHeroBanners.map((banner, idx) => {
            const hasLink = Boolean(banner.linkUrl);
            const isButtonMode = hasLink && banner.linkMode === 'button';
            const isExternal = hasLink && /^https?:\/\//i.test(banner.linkUrl!);
            const isImgLoaded = Boolean(loadedImages[banner.id]);
            const ctaClasses =
              'pointer-events-auto inline-flex items-center gap-1.5 sm:gap-2 bg-brand-accent hover:bg-brand-primary text-white font-bold text-[10px] sm:text-xs uppercase tracking-[0.14em] sm:tracking-[0.16em] px-3.5 sm:px-7 py-2 sm:py-3 rounded-none border border-white/15 shadow-xl transition-colors duration-200';

            const renderSlideImage = () => (
              <div className="w-full h-full relative">
                {!isImgLoaded && (
                  <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-800/80 to-neutral-950 animate-pulse" />
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={(el) => {
                    if (el && el.complete && el.naturalWidth > 0) {
                      markImageLoaded(banner.id);
                    }
                  }}
                  src={banner.imageUrl || ''}
                  alt={banner.title}
                  fetchPriority={idx === 0 ? 'high' : 'auto'}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  onLoad={() => markImageLoaded(banner.id)}
                  onError={() => markImageLoaded(banner.id)}
                  className={`w-full h-full object-contain object-center transition-opacity duration-500 ${
                    isImgLoaded ? 'opacity-100' : 'opacity-0'
                  }`}
                  draggable={false}
                />
              </div>
            );

            return (
              <div key={banner.id} className="min-w-full h-full flex-shrink-0 relative">
                {hasLink && !isButtonMode ? (
                  isExternal ? (
                    <a
                      href={banner.linkUrl!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-full block cursor-pointer select-none"
                    >
                      {renderSlideImage()}
                    </a>
                  ) : (
                    <Link
                      href={banner.linkUrl!}
                      className="w-full h-full block cursor-pointer select-none"
                    >
                      {renderSlideImage()}
                    </Link>
                  )
                ) : (
                  <div className="w-full h-full block select-none relative">
                    {renderSlideImage()}

                    {isButtonMode && isImgLoaded && (
                      <div
                        className={`absolute inset-0 z-10 pointer-events-none flex ${getButtonOverlayClasses(
                          banner.buttonPosition,
                        )}`}
                      >
                        {isExternal ? (
                          <a
                            href={banner.linkUrl!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={ctaClasses}
                          >
                            <span>{banner.buttonText || 'Ver más'}</span>
                            <TbArrowRight size={15} />
                          </a>
                        ) : (
                          <Link href={banner.linkUrl!} className={ctaClasses}>
                            <span>{banner.buttonText || 'Ver más'}</span>
                            <TbArrowRight size={15} />
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          /* Slide de respaldo editorial cooperativa gourmet */
          <div className="min-w-full h-full flex-shrink-0 bg-gradient-to-br from-black via-[#121212] to-[#230909] flex items-center justify-center relative">
            <div className="max-w-4xl mx-auto px-6 text-center text-white">
              <span className="inline-block px-3 py-1 bg-brand-accent text-white text-[11px] font-bold mb-4 uppercase tracking-[0.2em]">
                PRODUCTOS DE ORIGEN • DELIVERY EN LIMA Y PERÚ
              </span>
              <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-extrabold mb-4 tracking-tight uppercase leading-none">
                VINOS, CHOCOLATES, CACAO Y CAFÉ DE ORIGEN
              </h1>
              <p className="text-sm md:text-base mb-8 font-normal text-neutral-300 max-w-xl mx-auto">
                Vinos seleccionados, chocolates finos, derivados del cacao y café de especialidad elaborados por nuestra cooperativa con entrega rápida y comprobante electrónico.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/categories"
                  className="inline-block bg-brand-accent hover:bg-red-700 text-white font-bold text-xs uppercase tracking-widest py-3.5 px-8 rounded-none transition-colors"
                >
                  EXPLORAR CATÁLOGO
                </Link>
                <Link
                  href="/ofertas"
                  className="inline-block bg-white hover:bg-neutral-200 text-black font-bold text-xs uppercase tracking-widest py-3.5 px-8 rounded-none transition-colors"
                >
                  VER OFERTAS
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Flechas de navegación editoriales cuadradas */}
      {totalSlides > 1 && (
        <>
          <button
            onClick={prevSlide}
            className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-20 bg-white text-black hover:bg-brand-accent hover:text-white border border-black/15 w-8 h-8 sm:w-11 sm:h-11 flex items-center justify-center rounded-none shadow-lg opacity-0 group-hover:opacity-100 transition-all duration-200 cursor-pointer"
            aria-label="Anterior slide"
          >
            <TbChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            onClick={nextSlide}
            className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-20 bg-white text-black hover:bg-brand-accent hover:text-white border border-black/15 w-8 h-8 sm:w-11 sm:h-11 flex items-center justify-center rounded-none shadow-lg opacity-0 group-hover:opacity-100 transition-all duration-200 cursor-pointer"
            aria-label="Siguiente slide"
          >
            <TbChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          {/* Barras indicadoras inferiores */}
          <div className="absolute bottom-2 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 flex gap-2">
            {Array.from({ length: totalSlides }).map((_, index) => (
              <button
                key={index}
                onClick={() => setCurrentSlide(index)}
                className={`h-1 rounded-none transition-all duration-300 cursor-pointer ${
                  currentSlide === index
                    ? 'bg-brand-accent w-8'
                    : 'bg-white/60 hover:bg-white w-5'
                }`}
                aria-label={`Ir al slide ${index + 1}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};
