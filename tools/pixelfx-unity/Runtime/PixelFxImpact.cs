// Receives the "OnPixelFxImpact" event that PixelFxSheetImporter puts on a pixelfx clip's impact frame. Put it next
// to the Animator / SpriteRenderer playing the clip. The float is the hit-stop (seconds) the effect asks for (0: none).

using UnityEngine;
using UnityEngine.Events;

namespace PixelFx
{
    public class PixelFxImpact : MonoBehaviour
    {
        [System.Serializable] public class ImpactEvent : UnityEvent<float> { }

        public ImpactEvent onImpact = new ImpactEvent();
        [Tooltip("Pause the Animator for the effect's hit-stop at impact.")]
        public bool freezeAnimator = true;

        void OnPixelFxImpact(float freeze)
        {
            onImpact.Invoke(freeze);
            if (freezeAnimator && freeze > 0 && TryGetComponent(out Animator animator)) StartCoroutine(Freeze(animator, freeze));
        }

        System.Collections.IEnumerator Freeze(Animator animator, float seconds)
        {
            var speed = animator.speed;
            animator.speed = 0;
            yield return new WaitForSeconds(seconds);
            animator.speed = speed;
        }
    }
}
