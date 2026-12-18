function DirectionalLight() {
  return <directionalLight position={[0, 15, 0]} intensity={3} />;
}

export default function TableLighting() {
  return (
    <>
      <DirectionalLight />
    </>
  );
}
