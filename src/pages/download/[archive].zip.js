import { listArchives, zipArchive } from '../../lib/archives.js';

export const getStaticPaths = () => listArchives().map((archive) => ({ params: { archive: archive.name }, props: { archive } }));

export const GET = ({ props }) => new Response(zipArchive(props.archive), {
  headers: {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${props.archive.name}.zip"`,
  },
});
